import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { type IncomingMessage, type OutgoingHttpHeaders, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  LoadedSkill,
  Override,
  ScanResult,
  StepResult,
  UpdateStep,
} from '@harnessia/core';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { PlanUpdate } from './addUpdates';
import { type PanelServer, startServer } from './startServer';

const result: ScanResult = {
  skills: [],
  warnings: [],
  agents: [],
  folders: [],
  repositories: [],
  availableSkills: [],
};
const override: Override = { file: '/app/.claude/settings.local.json', seen: 'abc' };
const plan = {
  steps: [{ command: ['one'] }, { command: ['two'] }, { command: ['three'] }],
  files: [
    { path: 'new.md', state: 'new' },
    { path: 'same.md', state: 'changed' },
  ],
  output: '',
};
/** How the files of the plan are, for the server to compare. */
const stamp = (content: string) => ({
  source: 'commit',
  files: { 'new.md': content, 'same.md': 'same' },
});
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
const updates = {
  plan: vi.fn<PlanUpdate>(),
  toggle: vi.fn<(...args: string[]) => UpdateStep | undefined>(),
  run: vi.fn<(step: UpdateStep) => Promise<StepResult>>(),
};

const overrides = {
  read: vi.fn<(...args: unknown[]) => Promise<Override | { problem: string }>>(),
  write: vi.fn<(...args: unknown[]) => Promise<Override | { problem: string }>>(),
};

const starter = {
  findProblem: vi.fn<() => Promise<string | undefined>>(),
  list: vi.fn(async () => [{ id: 'a', kind: 'skill' as const, name: 'a' }]),
  rehearse: vi.fn(),
  isStarted: vi.fn<(path: string) => Promise<boolean>>(),
  rehearseUpdate: vi.fn(),
  stamp: vi.fn(),
  run: vi.fn<(...args: unknown[]) => Promise<StepResult>>(),
};

const excludeProject = vi.fn(async (): Promise<string | undefined> => undefined);
const chooseBase = vi.fn<(repository?: unknown) => Promise<string | undefined>>();

async function start(scan: () => Promise<ScanResult> = async () => result) {
  folders.add.mockReset().mockResolvedValue(undefined);
  folders.remove.mockReset().mockResolvedValue(undefined);
  starter.findProblem.mockReset().mockResolvedValue(undefined);
  starter.isStarted.mockReset().mockResolvedValue(false);
  starter.rehearse.mockReset().mockResolvedValue(plan);
  starter.rehearseUpdate.mockReset().mockResolvedValue(plan);
  starter.stamp.mockReset().mockResolvedValue(stamp('old'));
  starter.run.mockReset().mockResolvedValue({ ok: true, message: 'Done' });
  updates.plan.mockReset();
  updates.toggle
    .mockReset()
    .mockImplementation((...command) => ({ command, folder: '/app' }));
  updates.run.mockReset().mockResolvedValue({ ok: true, message: 'Done' });
  overrides.read.mockReset().mockResolvedValue(override);
  overrides.write.mockReset().mockResolvedValue(override);
  server = await startServer({
    scan,
    folders,
    updates,
    overrides,
    starter,
    chooseBase,
    excludeProject,
    assetsDir,
  });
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
    tokens: { listed: 0, name: 0 },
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
    loaded: [],
    harness: { isStarted: false, plugins: [], instructions: [], servers: [], hooks: [] },
  });
  const spare = (realPath: string) => ({
    id: 'spare',
    name: 'spare',
    summary: '',
    tokens: { listed: 0, name: 0 },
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

describe('update of a plugin', () => {
  let copies: { version: string }[];
  const steps = [{ command: ['one'] }, { command: ['two'], folder: '/code/app' }];

  beforeEach(async () => {
    copies = [{ version: '1' }, { version: '2' }];
    const plugin = { name: 'p@m', skills: ['a'] };
    await start(async () => ({
      ...result,
      warnings: [
        {
          kind: 'plugin-versions',
          paths: [],
          message: 'x',
          plugin: { ...plugin, copies },
        },
        { kind: 'duplicate-name', paths: [], message: 'y' },
      ],
    }));
    updates.plan.mockReturnValue(steps);
  });

  const scanned = async () => JSON.parse((await get('/api/scan')).body).warnings;
  const idOfUpdate = async () => (await scanned())[0].plugin.update.id;
  const update = (id: string) => get(`/api/plugins/${id}/update`, {}, 'POST');

  it('shows its commands in the scan, if there are any', async () => {
    const [first, second] = await scanned();
    expect(first.plugin.update).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{16}$/),
      steps,
    });
    expect(second).not.toHaveProperty('plugin');

    updates.plan.mockReturnValue(undefined);
    expect((await scanned())[0].plugin).not.toHaveProperty('update');
    expect(updates.run).not.toHaveBeenCalled();
  });

  it('runs every command in order, also after one that fails', async () => {
    updates.run.mockResolvedValueOnce({ ok: false, message: 'No' });
    const { status, body } = await update(await idOfUpdate());

    expect(status).toBe(200);
    expect(
      body
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    ).toEqual([
      { ok: false, message: 'No' },
      { ok: true, message: 'Done' },
    ]);
    expect(updates.run.mock.calls).toEqual(steps.map((step) => [step]));
  });

  it('runs nothing if the copies are not the ones that were shown', async () => {
    const id = await idOfUpdate();
    copies = [{ version: '1' }, { version: '3' }];
    const { status, body } = await update(id);

    expect(status).toBe(409);
    expect(body).toContain('have changed');
    expect((await update('unknown')).status).toBe(409);
    expect(updates.run).not.toHaveBeenCalled();
  });

  it('runs one at a time', async () => {
    const id = await idOfUpdate();
    let end = () => {};
    updates.run.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          end = () => resolve({ ok: true, message: 'Done' });
        }),
    );
    const first = update(id);
    await vi.waitFor(() => expect(updates.run).toHaveBeenCalled());

    const second = await update(id);
    expect(second.status).toBe(409);
    expect(second.body).toContain('under way');

    end();
    expect((await first).status).toBe(200);
    expect(updates.run).toHaveBeenCalledTimes(2);
    expect((await update(id)).status).toBe(200);
  });

  it('goes on when the browser leaves halfway', async () => {
    const id = await idOfUpdate();
    updates.run.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return { ok: true, message: 'Done' };
    });
    const { origin, hash } = new URL(server.url);
    const leave = new AbortController();
    await fetch(`${origin}/api/plugins/${id}/update`, {
      method: 'POST',
      headers: { 'x-harnessia-token': hash.slice(1) },
      signal: leave.signal,
    });
    leave.abort();

    await vi.waitFor(() => expect(updates.run).toHaveBeenCalledTimes(2));
    await vi.waitFor(async () => expect((await update(id)).status).toBe(200));
  });

  it('needs the session key and POST, from the panel itself', async () => {
    const path = `/api/plugins/${await idOfUpdate()}/update`;

    expect((await get(path, { 'x-harnessia-token': '' }, 'POST')).status).toBe(401);
    expect((await get(path, { origin: 'http://evil.example' }, 'POST')).status).toBe(403);
    expect((await get(path)).status).toBe(405);
    expect(updates.run).not.toHaveBeenCalled();
  });

  it('can be tried again after an unexpected failure', async () => {
    const id = await idOfUpdate();
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    updates.run.mockRejectedValueOnce(new Error('x'));

    const { origin, hash } = new URL(server.url);
    const headers = { 'x-harnessia-token': hash.slice(1) };
    const cut = await fetch(`${origin}/api/plugins/${id}/update`, {
      method: 'POST',
      headers,
    });
    // Cut short, so that it is not taken for a complete answer.
    await expect(cut.text()).rejects.toThrow();
    expect((await update(id)).status).toBe(200);
  });
});

describe('/api/repositories/<id>/skills/<id>/override', () => {
  const url = (skill = 'mine') => `/api/repositories/app/skills/${skill}/override`;
  const json = { 'content-type': 'application/json' };
  const put = (body: string, skill?: string, headers: OutgoingHttpHeaders = json) =>
    get(url(skill), { 'content-length': body.length, ...headers }, 'PUT', body);
  const change = JSON.stringify({ value: 'off', seen: 'abc', path: '/etc', name: 'x' });

  const loaded = (skill: string, more: Partial<LoadedSkill> = {}): LoadedSkill => ({
    skill,
    agent: 'claude-code',
    scope: 'personal',
    state: 'on',
    ...more,
  });
  const scanned = {
    ...result,
    skills: ['mine', 'plugged', 'synced', 'codex', 'elsewhere'].map((id) => ({
      id,
      name: `the ${id}`,
    })),
    repositories: [
      {
        id: 'app',
        path: '/app',
        loaded: [
          loaded('mine'),
          loaded('plugged', { scope: 'plugin', plugin: 'p@m' }),
          loaded('synced', { scope: 'synced' }),
          loaded('codex', { agent: 'codex', state: undefined }),
        ],
      },
    ],
  } as unknown as ScanResult;
  const scan = vi.fn(async () => scanned);

  it('reads and writes with the path and the name of the scan', async () => {
    await start(scan);

    expect(JSON.parse((await get(url())).body)).toEqual(override);
    expect(overrides.read).toHaveBeenCalledWith('/app', 'the mine');
    expect(overrides.write).not.toHaveBeenCalled();

    expect((await put(change)).status).toBe(200);
    expect(overrides.write).toHaveBeenCalledWith('/app', 'the mine', 'off', 'abc');
  });

  it('scans again after a change', async () => {
    await start(scan);
    scan.mockClear();
    await get(url());
    await get(url());
    expect(scan).toHaveBeenCalledTimes(1);

    await put(change);
    await get(url());

    expect(scan).toHaveBeenCalledTimes(2);
  });

  it.each(['plugged', 'synced', 'codex', 'elsewhere', 'nope'])(
    'refuses a skill these settings do not rule: %s',
    async (skill) => {
      await start(scan);

      expect((await put(change, skill)).status).toBe(404);
      expect(overrides.write).not.toHaveBeenCalled();
    },
  );

  it('writes nothing without the key, a JSON body or the right method', async () => {
    await start(scan);

    const key = { ...json, 'x-harnessia-token': 'no' };
    expect((await put(change, 'mine', key)).status).toBe(401);
    expect((await put('nope')).status).toBe(400);
    expect((await put(change, 'mine', { 'content-type': 'text/plain' })).status).toBe(
      400,
    );
    expect((await get(url(), {}, 'POST')).status).toBe(405);
    expect(overrides.write).not.toHaveBeenCalled();
  });

  it('gives the reason when it is refused, and one change at a time', async () => {
    await start(scan);
    overrides.write.mockResolvedValue({ problem: 'The file has changed' });
    const refused = await put(change);
    expect(refused.status).toBe(422);
    expect(JSON.parse(refused.body)).toEqual({ error: 'The file has changed' });

    let finish = (_: Override) => {};
    overrides.write.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const first = put(change);
    await vi.waitFor(() => expect(overrides.write).toHaveBeenCalledTimes(2));
    expect((await put(change)).status).toBe(409);
    finish(override);
    expect((await first).status).toBe(200);
  });
});

describe('/api/repositories/<id>/plugins/<name>/<action>', () => {
  const url = (name = 'p@m', action = 'disable') =>
    `/api/repositories/app/plugins/${encodeURIComponent(name)}/${action}`;
  const plugins = [{ name: 'p@m', state: 'on' }];
  const scan = vi.fn(
    async () =>
      ({
        ...result,
        repositories: [{ id: 'app', path: '/app', harness: { plugins } }],
      }) as unknown as ScanResult,
  );
  const step = { command: ['p@m', 'disable', '/app'], folder: '/app' };

  it('gives the command, and runs that same one when it is confirmed', async () => {
    await start(scan);
    scan.mockClear();

    expect(JSON.parse((await get(url())).body)).toEqual(step);
    expect(updates.run).not.toHaveBeenCalled();

    const reply = await get(url(), {}, 'POST');
    expect(JSON.parse(reply.body)).toEqual({ ok: true, message: 'Done' });
    expect(updates.run).toHaveBeenCalledExactlyOnceWith(step);
    await get('/api/scan');
    expect(scan).toHaveBeenCalledTimes(2);
  });

  it('runs nothing for what is not in the scan, nor without the key', async () => {
    await start(scan);

    for (const wrong of [url('other@m'), url('p@m', 'uninstall'), url('../p@m')])
      expect((await get(wrong, {}, 'POST')).status, wrong).not.toBe(200);
    const key = { 'x-harnessia-token': 'no' };
    expect((await get(url(), key, 'POST')).status).toBe(401);
    updates.toggle.mockReturnValue(undefined);
    expect((await get(url(), {}, 'POST')).status).toBe(422);
    expect(updates.run).not.toHaveBeenCalled();
  });

  it('runs one at a time', async () => {
    await start(scan);
    let finish = (_: StepResult) => {};
    updates.run.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const first = get(url(), {}, 'POST');
    await vi.waitFor(() => expect(updates.run).toHaveBeenCalled());

    expect((await get(url(), {}, 'POST')).status).toBe(409);

    finish({ ok: true, message: 'Done' });
    expect((await first).status).toBe(200);
  });
});

describe('starting a repository', () => {
  const [app, model] = ['app', 'model'].map((id) => ({ id, path: `/${id}` }));
  const scan = async () =>
    ({ ...result, repositories: [app, model] }) as unknown as ScanResult;
  const url = '/api/repositories/app/start/model';
  const body = JSON.stringify({ parts: ['a'], agents: ['codex'], path: '/etc' });
  const headers = { 'content-type': 'application/json', 'content-length': body.length };
  const rehearse = () => get(url, headers, 'POST', body);
  const run = async (id: string) => {
    const reply = await get(`/api/starts/${id}`, {}, 'POST');
    const lines = reply.body.trim().split('\n');
    return { status: reply.status, results: lines.map((line) => JSON.parse(line)) };
  };

  it('lists, rehearses and runs only the plan that was reviewed', async () => {
    await start(scan);

    expect(JSON.parse((await get(url)).body)).toEqual([
      { id: 'a', kind: 'skill', name: 'a' },
    ]);
    const old = JSON.parse((await rehearse()).body);
    const { id } = JSON.parse((await rehearse()).body);
    expect(starter.rehearse).toHaveBeenCalledWith(model, app, [], false, {
      parts: ['a'],
      agents: ['codex'],
    });
    for (const wrong of [old.id, 'nope']) expect((await run(wrong)).status).toBe(409);
    expect(starter.run).not.toHaveBeenCalled();

    starter.run.mockImplementation(async () => {
      starter.stamp.mockResolvedValue(stamp('new'));
      return { ok: true, message: 'Done' };
    });
    const { results } = await run(id);
    expect(starter.run.mock.calls).toEqual([
      [['one'], '/app'],
      [['two'], '/app'],
      [['three'], '/app'],
    ]);
    expect(results.map(({ ok }) => ok)).toEqual([true, true, true]);
    expect(results.at(-1).files).toEqual(['new.md']);
  });

  it('stops at a failure, and goes on from it', async () => {
    await start(scan);
    const { id } = JSON.parse((await rehearse()).body);
    starter.run
      .mockImplementationOnce(async () => {
        starter.stamp.mockResolvedValue(stamp('new'));
        return { ok: true, message: 'Done' };
      })
      .mockResolvedValueOnce({ ok: false, message: 'No network' });

    const first = await run(id);
    expect(first.results.map(({ message }) => message)).toEqual([
      'Done',
      'No network',
      expect.stringContaining('Not run'),
    ]);
    expect(first.results.at(-1).files).toEqual(['new.md']);

    // Its own first command has created it.
    starter.isStarted.mockResolvedValue(true);
    starter.run.mockClear();
    const second = await run(id);
    expect(starter.run.mock.calls.map(([command]) => command)).toEqual([
      ['two'],
      ['three'],
    ]);
    expect(second.results.map(({ ok }) => ok)).toEqual([true, true, true]);
  });

  it('never runs a plan that would write over something', async () => {
    await start(scan);
    starter.rehearse.mockResolvedValue({
      ...plan,
      files: [{ path: '.claude/x', state: 'taken' }],
    });
    const { id } = JSON.parse((await rehearse()).body);

    expect((await run(id)).status).toBe(409);
    expect(starter.run).not.toHaveBeenCalled();
  });

  it('can try again after a first command that left its apm.yml', async () => {
    await start(scan);
    const steps = [{ command: ['apm', 'init', '--yes'] }, { command: ['two'] }];
    starter.rehearse.mockResolvedValue({ ...plan, steps });
    const { id } = JSON.parse((await rehearse()).body);
    starter.run.mockResolvedValueOnce({ ok: false, message: 'It took too long' });
    await run(id);
    starter.isStarted.mockResolvedValue(true);
    starter.run.mockClear();

    const { status, results } = await run(id);

    expect(status).toBe(200);
    expect(results.map(({ ok }) => ok)).toEqual([true, true]);
    // That command would replace the file.
    expect(starter.run.mock.calls.map(([command]) => command)).toEqual([['two']]);
  });

  it('never touches a repository that is already started', async () => {
    await start(scan);
    const { id } = JSON.parse((await rehearse()).body);
    starter.isStarted.mockResolvedValue(true);

    expect((await get(url)).status).toBe(422);
    expect((await rehearse()).status).toBe(422);
    // What changed is its apm.yml.
    starter.stamp.mockResolvedValue(stamp('other'));
    expect((await run(id)).status).toBe(409);
    expect(starter.run).not.toHaveBeenCalled();
  });

  it('needs the key, two repositories and APM', async () => {
    await start(scan);

    expect((await get(url, { 'x-harnessia-token': 'no' })).status).toBe(401);
    expect(
      (await get('/api/starts/x', { 'x-harnessia-token': 'no' }, 'POST')).status,
    ).toBe(401);
    expect((await get('/api/repositories/app/start/app')).status).toBe(404);
    starter.findProblem.mockResolvedValue('APM is not installed');
    const reply = await get(url);
    expect(reply.status).toBe(422);
    expect(JSON.parse(reply.body).error).toBe('APM is not installed');
  });
});

describe('the base of the team', () => {
  const [app, model] = ['app', 'model'].map((id) => ({ id, path: `/${id}` }));
  const scan = vi.fn(
    async () =>
      ({
        ...result,
        repositories: [app, model],
        base: { path: '/model', repository: 'model', parts: [] },
      }) as unknown as ScanResult,
  );
  const put = (body: string, headers = {}) =>
    get(
      '/api/base',
      { 'content-type': 'application/json', 'content-length': body.length, ...headers },
      'PUT',
      body,
    );

  it('is chosen by id, changed and removed', async () => {
    chooseBase.mockReset().mockResolvedValue(undefined);
    await start(scan);

    expect((await put('{"repository":"model"}')).status).toBe(200);
    expect(chooseBase).toHaveBeenLastCalledWith(model);
    expect((await put('{"repository":null}')).status).toBe(200);
    expect(chooseBase).toHaveBeenLastCalledWith(undefined);
    // Each one is a new scan.
    scan.mockClear();
    await get('/api/scan');
    expect(scan).toHaveBeenCalledTimes(1);
  });

  it('refuses the rest', async () => {
    chooseBase.mockReset().mockResolvedValue('It has no apm.yml.');
    await start(scan);

    const reply = await put('{"repository":"app"}');
    expect(reply.status).toBe(422);
    expect(JSON.parse(reply.body).error).toBe('It has no apm.yml.');
    chooseBase.mockClear();
    expect((await put('{"repository":"/etc"}')).status).toBe(404);
    expect((await put('{}')).status).toBe(400);
    const key = { 'x-harnessia-token': 'no' };
    expect((await put('{"repository":null}', key)).status).toBe(401);
    expect(chooseBase).not.toHaveBeenCalled();
  });

  it('can leave a repository out of its map', async () => {
    await start(scan);
    const set = (id: string, body: string, headers = {}) => {
      const length = { 'content-length': body.length };
      const all = { 'content-type': 'application/json', ...length, ...headers };
      return get(`/api/base/projects/${id}`, all, 'PUT', body);
    };

    expect((await set('app', '{"isExcluded":true}')).status).toBe(200);
    expect(excludeProject).toHaveBeenCalledWith('/app', true);
    excludeProject.mockClear();
    expect((await set('nope', '{"isExcluded":true}')).status).toBe(404);
    expect((await set('app', '{"isExcluded":"yes"}')).status).toBe(400);
    const key = { 'x-harnessia-token': 'no' };
    expect((await set('app', '{"isExcluded":true}', key)).status).toBe(401);
    expect(excludeProject).not.toHaveBeenCalled();
  });

  it('rehearses how to bring a repository closer to it, and runs only that', async () => {
    const projects = [{ repository: 'app', parts: [], updates: [], extras: 0 }];
    const base = { path: '/model', repository: 'model', parts: [], projects };
    await start(async () => ({ ...(await scan()), base }) as unknown as ScanResult);
    const update = (id: string, body: string, headers = {}) => {
      const length = { 'content-length': body.length };
      const all = { 'content-type': 'application/json', ...length, ...headers };
      return get(`/api/base/projects/${id}/update`, all, 'POST', body);
    };

    const { id } = JSON.parse((await update('app', '{"parts":["a"]}')).body);
    expect(starter.rehearseUpdate).toHaveBeenCalledWith(model, app, ['a']);
    expect(starter.run).not.toHaveBeenCalled();
    // Somebody has changed one of its files.
    starter.stamp.mockResolvedValue(stamp('mine'));
    const late = await get(`/api/starts/${id}`, {}, 'POST');
    expect(late.status).toBe(409);
    expect(JSON.parse(late.body).error).toContain('Review it again');
    expect(starter.run).not.toHaveBeenCalled();
    starter.stamp.mockResolvedValue(stamp('old'));
    expect((await get(`/api/starts/${id}`, {}, 'POST')).status).toBe(200);

    starter.rehearseUpdate.mockClear();
    // The base itself, or one that is left out.
    expect((await update('model', '{"parts":["a"]}')).status).toBe(404);
    expect((await update('app', '{"parts":"a"}')).status).toBe(400);
    const key = { 'x-harnessia-token': 'no' };
    expect((await update('app', '{"parts":["a"]}', key)).status).toBe(401);
    starter.findProblem.mockResolvedValue('APM is not installed');
    expect((await update('app', '{"parts":["a"]}')).status).toBe(422);
    expect(starter.rehearseUpdate).not.toHaveBeenCalled();
  });

  it('offers what its apm.yml says when it is the source', async () => {
    await start(scan);
    starter.list.mockClear();

    await get('/api/repositories/app/start/model');
    expect(starter.list).toHaveBeenLastCalledWith(model, app, [], true);
    await get('/api/repositories/model/start/app');
    expect(starter.list).toHaveBeenLastCalledWith(app, model, [], false);
  });
});
