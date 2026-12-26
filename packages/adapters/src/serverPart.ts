import { describeServer } from './describeServer';
import type { Part } from './Part';

/** An MCP server, declared as in `.mcp.json`. */
export function serverPart(name: string, server: unknown): Part {
  const part = { id: `server ${name}`, kind: 'server' as const, name };
  const found = describeServer(name, server);
  if ('reason' in found) return { ...part, reason: found.reason };
  const { args, variables } = found;
  const note = `Its values are not copied. Set ${variables.join(', ')}.`;
  return { ...part, server: args, ...(variables.length > 0 && { note }) };
}
