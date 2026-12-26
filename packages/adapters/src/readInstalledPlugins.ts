import { isAbsolute, join } from 'node:path';
import type { SkillRoot, Warning } from '@harnessia/core';
import { exists } from './exists';
import { findPluginSkills } from './findPluginSkills';
import { asFields, asText, type Fields, readJson } from './readJson';

/** Where a plugin is, even if it has no skills. */
export interface PluginFolder {
  name: string;
  path: string;
  scope: 'plugin' | 'synced';
  /** The only project it is installed for, if there is one. */
  project?: string;
}

/** Skills of the plugins Claude Code has installed, for the user or for a project. */
export async function readInstalledPlugins(
  config: string,
): Promise<{ roots: SkillRoot[]; plugins: PluginFolder[]; warnings: Warning[] }> {
  const file = join(config, 'plugins', 'installed_plugins.json');
  const list = await readJson(file);
  if (!list) {
    const message = 'The list of installed plugins is not valid';
    return {
      roots: [],
      plugins: [],
      warnings: (await exists(file))
        ? [{ kind: 'unreadable', paths: [file], message }]
        : [],
    };
  }

  const markets = await readJson(join(config, 'plugins', 'known_marketplaces.json'));
  const roots: SkillRoot[] = [];
  const plugins: PluginFolder[] = [];
  for (const [name, entries] of Object.entries(asFields(list.plugins))) {
    const offer = await readOffer(name, markets);
    for (const entry of [entries].flat().map(asFields)) {
      const path = asText(entry.installPath);
      if (!path || !isAbsolute(path)) continue;
      const project = asText(entry.projectPath);
      plugins.push({ name, path, scope: 'plugin', ...(project && { project }) });
      // Claude Code writes "unknown" when the plugin has no version.
      const version = entry.version === 'unknown' ? undefined : asText(entry.version);
      const isMarket = offer.source === './' || offer.source === '.';
      const onlyOffered = isMarket && offer.skills !== undefined;
      for (const skills of await findPluginSkills(path, offer.skills, onlyOffered)) {
        roots.push({
          ...skills,
          scope: 'plugin',
          ...(project && { project }),
          plugin: { name, version, scope: asText(entry.scope), file },
        });
      }
    }
  }
  return { roots, plugins, warnings: [] };
}

/** What the marketplace says about a plugin named `plugin@marketplace`. */
export async function readOffer(
  id: string,
  markets: Fields | undefined,
): Promise<Fields> {
  const at = id.lastIndexOf('@');
  const folder = asText(asFields(markets?.[id.slice(at + 1)]).installLocation);
  if (!folder || !isAbsolute(folder)) return {};
  const market = await readJson(join(folder, '.claude-plugin', 'marketplace.json'));
  const offers = [market?.plugins].flat().map(asFields);
  return offers.find((offer) => offer.name === id.slice(0, at)) ?? {};
}
