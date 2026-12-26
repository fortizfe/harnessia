import type { IncomingMessage } from 'node:http';

const MAX_BYTES = 8192;

/** The `path` of a small JSON body, or undefined if the body is anything else. */
export async function readPath(request: IncomingMessage): Promise<string | undefined> {
  if (request.headers['content-type'] !== 'application/json') return undefined;
  if (Number(request.headers['content-length'] ?? 0) > MAX_BYTES) return undefined;
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > MAX_BYTES) return undefined;
      chunks.push(chunk);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return typeof body?.path === 'string' ? body.path : undefined;
  } catch {
    return undefined;
  }
}
