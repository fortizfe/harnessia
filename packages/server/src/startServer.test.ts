import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { type IncomingMessage, type OutgoingHttpHeaders, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ScanResult } from '@harnessia/core';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type PanelServer, startServer } from './startServer';

const result: ScanResult = {
  skills: [],
  warnings: [],
  folders: [],
  repositories: [],
  availableSkills: [],
};
let assetsDir: string;
let server: PanelServer;

beforeAll(async () => {
  assetsDir = await mkdtemp(join(tmpdir(), 'harnessia-web-'));
  await mkdir(join(assetsDir, 'assets'));
  await writeFile(join(assetsDir, 'index.html'), '<title>panel</title>');
  await writeFile(join(assetsDir, 'assets', 'app.js'), 'run()');
});

afterAll(() => rm(assetsDir, { recursive: true, force: true }));
afterEach(() => server.close());

const folders = { add: vi.fn(), remove: vi.fn() };

async function start(scan: () => Promise<ScanResult> = async () => result) {
  folders.add.mockReset().mockResolvedValue(undefined);
  folders.remove.mockReset().mockResolvedValue(undefined);
  server = await startServer({ scan, folders, assetsDir });
  return server;
}

interface Reply {
  status: number;
  body: string;
  headers: IncomingMessage['headers'];
}

/** `fetch` forbids setting `Host`, so requests go through `node:http`. */
function get(
  path: string,
  headers: OutgoingHttpHeaders = {},
  method = 'GET',
  content = '',
) {
  const { port, hash } = new URL(server.url);
  // Sends the session key unless a test says otherwise.
  const sent = { 'x-harnessia-token': hash.slice(1), ...headers };
  return new Promise<Reply>((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, method, headers: sent }, (response) => {
      let body = '';
      response.on('data', (chunk) => {
        body += chunk;
      });
      response.on('end', () =>
        resolve({ status: response.statusCode ?? 0, body, headers: response.headers }),
      );
    })
      .on('error', reject)
      .end(content);
  });
}

const send = (method: string, body: string, headers: OutgoingHttpHeaders = {}) => {
  // Node does not announce the body of a DELETE on its own; browsers do.
  const type = { 'content-type': 'application/json', 'content-length': body.length };
  return get('/api/folders', { ...type, ...headers }, method, body);
};

const port = () => new URL(server.url).port;

describe('startServer', () => {
  it('listens on the loopback address only', async () => {
    await start();

    expect(server.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/#[\w-]{43}$/);
    expect(server.address).toBe('127.0.0.1');
  });

  it('serves the scan with its time', async () => {
    await start();

    const reply = await get('/api/scan');

    expect(reply.status).toBe(200);
    expect(reply.headers['content-type']).toBe('application/json');
    expect(JSON.parse(reply.body)).toEqual({ ...result, scannedAt: expect.any(String) });
  });

  it('serves the panel files with security headers', async () => {
    await start();

    const page = await get('/');
    const script = await get('/assets/app.js');

    expect(page.body).toContain('panel');
    expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(script.headers['content-type']).toBe('text/javascript; charset=utf-8');
    for (const reply of [page, script]) {
      expect(reply.headers['content-security-policy']).toContain("default-src 'none'");
      expect(reply.headers['x-content-type-options']).toBe('nosniff');
      expect(reply.headers['referrer-policy']).toBe('no-referrer');
      expect(reply.headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(reply.headers['cache-control']).toBe('no-store');
    }
  });

  it('rejects a foreign Host, as in DNS rebinding', async () => {
    await start();

    for (const host of ['evil.example', `evil.example:${port()}`, '127.0.0.1']) {
      expect((await get('/api/scan', { host })).status, host).toBe(403);
    }
  });

  it('rejects a foreign Origin', async () => {
    await start();

    for (const origin of ['https://evil.example', 'null', 'http://127.0.0.1:1']) {
      expect((await get('/api/scan', { origin })).status, origin).toBe(403);
    }
  });

  it('accepts localhost and a matching Origin', async () => {
    await start();
    const host = `localhost:${port()}`;

    expect((await get('/api/scan', { host, origin: `http://${host}` })).status).toBe(200);
  });

  it('serves nothing outside the panel files', async () => {
    await start();

    for (const path of ['/nope', '/assets', '/../package.json', '/%2e%2e/secret']) {
      expect((await get(path)).status, path).toBe(404);
    }
  });

  it('gives the scan only to who has the session key', async () => {
    const scan = vi.fn(async () => result);
    await start(scan);
    const key = new URL(server.url).hash.slice(1);

    for (const wrong of ['', 'nope', 'x'.repeat(key.length), `${key}x`]) {
      const reply = await get('/api/scan', { 'x-harnessia-token': wrong });
      expect(reply.status, wrong).toBe(401);
    }
    expect(scan).not.toHaveBeenCalled();
    // The panel files hold no data, and the page needs them to read the key.
    expect((await get('/', { 'x-harnessia-token': '' })).status).toBe(200);
  });

  it('uses a different key on every start', async () => {
    const first = new URL((await start()).url).hash;
    await server.close();

    expect(new URL((await start()).url).hash).not.toBe(first);
  });

  it('only answers GET', async () => {
    await start();

    expect((await get('/api/scan', {}, 'POST')).status).toBe(405);
  });

  it('shares one scan between simultaneous requests', async () => {
    let finish = () => {};
    const scan = vi.fn(
      () =>
        new Promise<ScanResult>((resolve) => {
          finish = () => resolve(result);
        }),
    );
    await start(scan);

    const replies = Promise.all([get('/api/scan'), get('/api/scan')]);
    await vi.waitFor(() => expect(scan).toHaveBeenCalled());
    // Give the second request time to arrive while the first scan is still running.
    await get('/');
    finish();

    expect((await replies).map((r) => r.status)).toEqual([200, 200]);
    expect(scan).toHaveBeenCalledTimes(1);
  });

  it('reports a failed scan without details, and scans again next time', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const scan = vi
      .fn(async () => result)
      .mockRejectedValueOnce(new Error('/secret/path'));
    await start(scan);

    const failed = await get('/api/scan');

    expect(failed.status).toBe(500);
    expect(failed.body).not.toContain('secret');
    expect(log).toHaveBeenCalled();
    expect((await get('/api/scan')).status).toBe(200);
    log.mockRestore();
  });

  it('adds and removes a search folder', async () => {
    await start();

    expect((await send('POST', '{"path":"~/code"}')).status).toBe(200);
    expect(folders.add).toHaveBeenCalledWith('~/code');
    expect((await send('DELETE', '{"path":"/home/code"}')).status).toBe(200);
    expect(folders.remove).toHaveBeenCalledWith('/home/code');
  });

  it('gives the reason when a folder is refused', async () => {
    await start();
    folders.add.mockResolvedValue('This folder does not exist.');

    const reply = await send('POST', '{"path":"~/x"}');

    expect(reply.status).toBe(422);
    expect(JSON.parse(reply.body)).toEqual({ error: 'This folder does not exist.' });
  });

  it('says so when the configuration cannot be written', async () => {
    await start();
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    folders.add.mockRejectedValue(new Error('EACCES /secret'));

    const reply = await send('POST', '{"path":"~/x"}');

    expect(reply.status).toBe(500);
    expect(reply.body).not.toContain('secret');
  });

  it.each([
    ['without the session key', { 'x-harnessia-token': '' }, '{"path":"~/x"}', 401],
    ['from another origin', { origin: 'https://evil.example' }, '{"path":"~/x"}', 403],
    ['as a plain form', { 'content-type': 'text/plain' }, '{"path":"~/x"}', 400],
    ['that is not JSON', {}, '{', 400],
    ['without a path', {}, '{"path":3}', 400],
    ['that is null', {}, 'null', 400],
    ['that is too big', {}, JSON.stringify({ path: 'x'.repeat(10_000) }), 400],
  ])('refuses a change %s', async (_, headers, body, status) => {
    await start();

    expect((await send('POST', body, headers)).status).toBe(status);
    expect(folders.add).not.toHaveBeenCalled();
  });

  it('accepts changes only where they belong', async () => {
    await start();

    expect((await send('PUT', '{"path":"~/x"}')).status).toBe(405);
    expect((await get('/api/scan', {}, 'POST', '{"path":"~/x"}')).status).toBe(405);
    expect((await get('/api/scan?path=/etc')).status).toBe(404);
  });

  it('does not answer with a scan that began before the change', async () => {
    const scans: ((value: ScanResult) => void)[] = [];
    await start(() => new Promise((resolve) => scans.push(resolve)));
    const before = get('/api/scan');
    await vi.waitFor(() => expect(scans).toHaveLength(1));

    await send('POST', '{"path":"~/x"}');
    const after = get('/api/scan');
    await vi.waitFor(() => expect(scans).toHaveLength(2));
    scans[0]?.(result);
    await before;
    const shared = get('/api/scan');
    // A later request that is answered: by then the server has the previous one.
    await get('/');
    scans[1]?.({ ...result, folders: [{ path: '/new' }] });

    expect(JSON.parse((await after).body).folders).toEqual([{ path: '/new' }]);
    expect(JSON.parse((await shared).body).folders).toEqual([{ path: '/new' }]);
    expect(scans).toHaveLength(2);
  });
});

describe('GET /api/skills/<id>', () => {
  const skill = (realPath: string) => ({
    id: 'abc',
    name: 'one',
    summary: '',
    realPath,
    installations: [],
    origin: { kind: 'unknown' as const },
  });
  const withSkill = () =>
    start(async () => ({ ...result, skills: [skill(join(assetsDir, 'one'))] }));

  beforeAll(async () => {
    await mkdir(join(assetsDir, 'one'));
    await writeFile(join(assetsDir, 'one', 'SKILL.md'), '---\nname: one\n---\nText');
  });

  it('serves the document of a skill in the scan', async () => {
    await withSkill();

    const reply = await get('/api/skills/abc');

    expect(reply.status).toBe(200);
    expect(JSON.parse(reply.body)).toEqual({
      metadata: 'name: one',
      body: 'Text',
      invalidYaml: false,
    });
  });

  it('needs the session key', async () => {
    await withSkill();

    expect((await get('/api/skills/abc', { 'x-harnessia-token': 'no' })).status).toBe(
      401,
    );
  });

  it.each(['nope', '..%2fone', '%2Fetc%2Fpasswd', ''])(
    'finds nothing for the id "%s"',
    async (id) => {
      await withSkill();

      expect((await get(`/api/skills/${id}`)).status).toBe(404);
    },
  );

  it('finds nothing when the file is gone', async () => {
    await start(async () => ({ ...result, skills: [skill(join(assetsDir, 'gone'))] }));

    expect((await get('/api/skills/abc')).status).toBe(404);
  });

  it('only reads', async () => {
    await withSkill();

    expect((await get('/api/skills/abc', {}, 'POST')).status).toBe(405);
  });
});

describe('repositories', () => {
  const repository = (path: string) => ({
    id: 'abc',
    name: 'r',
    path,
    skills: ['spare'],
  });
  const spare = (realPath: string) => ({
    id: 'spare',
    name: 'spare',
    summary: '',
    realPath,
    installations: [],
    origin: { kind: 'unknown' as const },
  });
  const withRepository = (path = join(assetsDir, 'repo')) =>
    start(async () => ({
      ...result,
      repositories: [repository(path)],
      availableSkills: [spare(join(assetsDir, 'spare'))],
    }));

  beforeAll(async () => {
    execFileSync('git', ['init', '-q', join(assetsDir, 'repo')]);
    await mkdir(join(assetsDir, 'spare'));
    await writeFile(join(assetsDir, 'spare', 'SKILL.md'), 'Spare');
  });

  it('checks a repository of the scan when asked', async () => {
    await withRepository();

    const reply = await get('/api/repositories/abc/check', {}, 'POST');

    expect(reply.status).toBe(200);
    expect(JSON.parse(reply.body)).toMatchObject({ status: 'not-comparable' });
  });

  it('serves the document of a skill that is not installed', async () => {
    await withRepository();

    expect(JSON.parse((await get('/api/skills/spare')).body)).toMatchObject({
      body: 'Spare',
    });
  });

  it.each([
    ['no session key', { 'x-harnessia-token': 'no' }, 'POST', 401],
    ['another origin', { origin: 'http://evil.example' }, 'POST', 403],
    ['a GET, which must not use the network', {}, 'GET', 405],
  ])('refuses %s', async (_, headers, method, status) => {
    await withRepository();

    const reply = await get('/api/repositories/abc/check', headers, method);

    expect(reply.status).toBe(status);
  });

  it('finds no repository it did not scan', async () => {
    await withRepository();

    for (const id of ['nope', '..%2fabc']) {
      const reply = await get(`/api/repositories/${id}/check`, {}, 'POST');
      expect(reply.status).toBe(404);
    }
  });

  it('says when git cannot read it, without details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await withRepository(join(assetsDir, 'nowhere'));

    const reply = await get('/api/repositories/abc/check', {}, 'POST');

    expect(reply.status).toBe(500);
    expect(reply.body).not.toContain('nowhere');
    vi.mocked(console.error).mockRestore();
  });
});
