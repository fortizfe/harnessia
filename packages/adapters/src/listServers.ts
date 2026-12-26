import type { McpServer } from '@harnessia/core';
import { asFields } from './readJson';

const TYPES = new Map<unknown, McpServer['type']>([
  ['stdio', 'stdio'],
  ['http', 'http'],
  ['streamable-http', 'http'],
  ['sse', 'sse'],
  ['ws', 'ws'],
]);

/** Only the name and the type: every other field may hold a secret. */
export function listServers(
  servers: unknown,
  file: string,
  plugin?: string,
): McpServer[] {
  return Object.entries(asFields(servers)).map(([name, server]) => {
    const { type, url } = asFields(server);
    // Claude Code takes one without a type as a command, and refuses it if it has a URL.
    const known = type === undefined ? (url ? undefined : 'stdio') : TYPES.get(type);
    return { name, ...(known && { type: known }), file, ...(plugin && { plugin }) };
  });
}
