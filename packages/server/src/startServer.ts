import { readdir, readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, relative, sep } from 'node:path';
import type { ScanReport, ScanResult } from '@harnessia/core';

export interface PanelServer {
  url: string;
  address: string;
  close(): Promise<void>;
}

const HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; " +
    "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

interface Asset {
  type: string;
  body: Buffer;
}

export async function startServer(options: {
  scan: () => Promise<ScanResult>;
  assetsDir: string;
}): Promise<PanelServer> {
  const assets = await loadAssets(options.assetsDir);
  let running: Promise<ScanReport> | undefined;

  function report(): Promise<ScanReport> {
    running ??= options
      .scan()
      .then((result) => ({ ...result, scannedAt: new Date().toISOString() }))
      .finally(() => {
        running = undefined;
      });
    return running;
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const send = (status: number, type: string, body: string | Buffer) => {
      response.writeHead(status, { ...HEADERS, 'Content-Type': type }).end(body);
    };
    const json = (status: number, value: unknown) =>
      send(status, 'application/json', JSON.stringify(value));

    if (!isLocal(request)) return json(403, { error: 'Forbidden' });
    if (request.method !== 'GET') return json(405, { error: 'Method not allowed' });

    if (request.url === '/api/scan') {
      try {
        return json(200, await report());
      } catch (error) {
        console.error(error);
        return json(500, { error: 'The scan failed. See the terminal for details.' });
      }
    }

    // Only files loaded at startup are served: a request never reaches the disk.
    const asset = assets.get(request.url ?? '');
    if (!asset) return json(404, { error: 'Not found' });
    send(200, asset.type, asset.body);
  }

  const server = createServer(handle);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject).listen(0, '127.0.0.1', resolve);
  });
  const { address, port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    address,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** Refuses other host names (DNS rebinding) and pages from other origins. */
function isLocal({ headers, socket }: IncomingMessage): boolean {
  const { host, origin } = headers;
  const port = socket.localPort;
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return false;
  return origin === undefined || origin === `http://${host}`;
}

async function loadAssets(dir: string): Promise<Map<string, Asset>> {
  const assets = new Map<string, Asset>();
  for (const entry of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const url = `/${relative(dir, file).split(sep).join('/')}`;
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    assets.set(url, { type, body: await readFile(file) });
  }
  const index = assets.get('/index.html');
  if (index) assets.set('/', index);
  return assets;
}
