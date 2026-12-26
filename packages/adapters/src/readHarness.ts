import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import type { AgentAdapter, HookSet, McpServer, PluginState } from '@harnessia/core';
import { findInstructions, type InstructionPlace } from './findInstructions';
import { listServers } from './listServers';
import { readConfig } from './readConfig';
import { type PluginFolder, readInstalledPlugins } from './readInstalledPlugins';
import { readPluginParts } from './readPluginParts';
import { readStates } from './readStates';
import { readSyncedPlugins } from './readSyncedPlugins';

/** What Claude Code finds in a repository, besides skills. */
export async function readHarness(
  config: string,
  repository: string,
): ReturnType<NonNullable<AgentAdapter['readHarness']>> {
  const mcp = join(repository, '.mcp.json');
  const [instructions, declared, states, installed, synced] = await Promise.all([
    readInstructions(config, repository),
    readConfig(mcp),
    readStates(config, repository),
    readInstalledPlugins(config),
    readSyncedPlugins(config),
  ]);

  const servers: McpServer[] = listServers(declared.fields.mcpServers, mcp);
  const hooks: HookSet[] = [...states.hooks];
  const damaged = declared.isDamaged ? [mcp] : [];
  // One installed for the project goes before the one of the user.
  const plugins = new Map<string, PluginFolder>();
  /** Those that can be turned on or off in one repository: not the synced ones. */
  const installedHere = new Map<string, PluginState>();
  for (const plugin of [...installed.plugins, ...synced.plugins]) {
    const { name, path, scope, project } = plugin;
    if (project && (await realpath(project).catch(() => project)) !== repository)
      continue;
    const state = states.stateOf('', {
      path,
      agent: '',
      scope,
      plugin: { name, file: '' },
    });
    if (scope === 'plugin') installedHere.set(name, { name, ...state });
    if (state.state === 'on' && (project || !plugins.has(name)))
      plugins.set(name, plugin);
  }
  for (const { name, path } of plugins.values()) {
    const parts = await readPluginParts(path, name);
    servers.push(...parts.servers);
    hooks.push(...parts.hooks);
    damaged.push(...parts.damaged);
  }

  return {
    instructions,
    plugins: [...installedHere.values()].sort((a, b) => a.name.localeCompare(b.name)),
    servers,
    hooks,
    warnings: damaged.map((file) => ({
      kind: 'unreadable',
      paths: [file],
      message: 'The MCP servers or hooks in this file are not valid',
    })),
  };
}

async function readInstructions(config: string, repository: string) {
  const inside = (...path: string[]) => join(repository, ...path);
  const own = await findInstructions([
    inside('CLAUDE.md'),
    inside('.claude', 'CLAUDE.md'),
    inside('CLAUDE.local.md'),
  ]);
  const places: InstructionPlace[] = [
    join(config, 'CLAUDE.md'),
    { folder: join(config, 'rules'), ending: '.md' },
    // Any of its own files is instead of these.
    ...(own.length > 0 ? own : [inside('AGENTS.md'), inside('.claude', 'AGENTS.md')]),
    { folder: inside('.claude', 'rules'), ending: '.md' },
  ];
  return findInstructions(places);
}
