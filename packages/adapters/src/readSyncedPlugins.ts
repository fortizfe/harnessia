import { join } from 'node:path';
import type { SkillRoot } from '@harnessia/core';
import { findPluginSkills } from './findPluginSkills';
import { listFolders } from './listFolders';
import type { PluginFolder } from './readInstalledPlugins';
import { asText, readJson } from './readJson';

/**
 * Skills of the plugins that Claude Code downloads from claude.ai.
 * shortcut: this layout is not documented; if it changes they stop being listed.
 */
export async function readSyncedPlugins(
  config: string,
): Promise<{ roots: SkillRoot[]; plugins: PluginFolder[] }> {
  const synced = join(config, 'plugins', 'synced');
  const roots: SkillRoot[] = [];
  const plugins: PluginFolder[] = [];
  for (const account of await listFolders(synced)) {
    // `name~g2` is the second download of `name`: only the last one is in use.
    const last = new Map<string, { folder: string; generation: number }>();
    for (const folder of await listFolders(join(synced, account))) {
      const [, base = folder, number = '0'] = /^(.*)~g(\d+)$/.exec(folder) ?? [];
      const generation = Number(number);
      if (generation >= (last.get(base)?.generation ?? 0))
        last.set(base, { folder, generation });
    }

    for (const { folder } of last.values()) {
      const path = join(synced, account, folder);
      const manifest = await readJson(join(path, '.claude-plugin', 'plugin.json'));
      const name = asText(manifest?.name);
      if (!name) continue;
      const file = `${path}.meta.json`;
      const market = asText((await readJson(file))?.marketplace_name);
      const plugin = {
        name: market ? `${name}@${market}` : name,
        version: asText(manifest?.version),
        file,
      };
      plugins.push({ name: plugin.name, path, scope: 'synced' });
      for (const skills of await findPluginSkills(path, undefined, false)) {
        roots.push({ ...skills, scope: 'synced', plugin });
      }
    }
  }
  return { roots, plugins };
}
