import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { type IncomingMessage, type OutgoingHttpHeaders, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ScanResult } from '@harnessia/core';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type PanelServer, startServer } from './startServer';

const result: ScanResult = { skills: [], warnings: [], folders: [] };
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

async function start(scan: () => Promise<ScanResult> = async () => result) {
  server = await startServer({ scan, assetsDir });
  return server;
}

interface Reply {
  status: number;
  body: string;
  headers: IncomingMessage['headers'];
}

/** `fetch` forbids setting `Host`, so requests go through `node:http`. */
function get(path: string, headers: OutgoingHttpHeaders = {}, method = 'GET') {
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
      .end();
  });
}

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
});
