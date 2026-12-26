import type { IncomingMessage } from 'node:http';

const MAX_BYTES = 8192;

/** The fields of a small JSON body, or undefined if the body is anything else. */
export async function readBody(
  request: IncomingMessage,
): Promise<Record<string, unknown> | undefined> {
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
    return typeof body === 'object' && body ? body : undefined;
  } catch {
    return undefined;
  }
}
