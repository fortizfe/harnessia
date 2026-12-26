import { join, resolve } from 'node:path';
import type { HookSet, McpServer } from '@harnessia/core';
import { countHooks } from './countHooks';
import { isInside } from './isInside';
import { listServers } from './listServers';
import { readConfig } from './readConfig';
import { asFields } from './readJson';

/** MCP servers and hooks of a plugin, in the order in which Claude Code loads them. */
export async function readPluginParts(folder: string, plugin: string) {
  const manifest = join(folder, '.claude-plugin', 'plugin.json');
  const { fields, isDamaged } = await readConfig(manifest);
  const damaged = isDamaged ? [manifest] : [];

  /** A list of the manifest may name files, and have the content itself. */
  async function read<Part>(
    standard: string,
    declared: unknown,
    parse: (content: unknown, file: string, isInline: boolean) => Part[],
  ) {
    const files = new Set<string>();
    const parts: Part[] = [];
    for (const item of [standard, declared].flat()) {
      if (typeof item !== 'string') {
        parts.push(...parse(item, manifest, true));
        continue;
      }
      const file = resolve(folder, item);
      // shortcut: an `.mcpb` bundle or its URL is not opened; do it if one appears.
      if (!file.endsWith('.json') || files.has(file) || !(await isInside(file, folder)))
        continue;
      files.add(file);
      const config = await readConfig(file);
      if (config.isDamaged) damaged.push(file);
      parts.push(...parse(config.fields, file, false));
    }
    return parts;
  }

  const servers = await read<McpServer>('.mcp.json', fields.mcpServers, (content, file) =>
    listServers(asFields(content).mcpServers ?? content, file, plugin),
  );
  const hooks = await read<HookSet>(
    'hooks/hooks.json',
    fields.hooks,
    (content, file, isInline) =>
      countHooks(isInline ? content : asFields(content).hooks, file, plugin),
  );
  return {
    // The last one with a name replaces the others.
    servers: [...new Map(servers.map((server) => [server.name, server])).values()],
    hooks: [...Map.groupBy(hooks, ({ file, event }) => `${file}\n${event}`).values()].map(
      (same) => ({
        ...(same[0] as HookSet),
        count: same.reduce((all, { count }) => all + count, 0),
      }),
    ),
    damaged,
  };
}
