import { access } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { SkillRoot, Warning } from '@harnessia/core';
import { findPluginSkills } from './findPluginSkills';
import { asFields, asText, type Fields, readJson } from './readJson';

/** Skills of the plugins Claude Code has installed, for the user or for a project. */
export async function readInstalledPlugins(
  config: string,
): Promise<{ roots: SkillRoot[]; warnings: Warning[] }> {
  const file = join(config, 'plugins', 'installed_plugins.json');
  const list = await readJson(file);
  if (!list) {
    const missing = await access(file).then(
      () => false,
      () => true,
    );
    const message = 'The list of installed plugins is not valid';
    return {
      roots: [],
      warnings: missing ? [] : [{ kind: 'unreadable', paths: [file], message }],
    };
  }

  const markets = await readJson(join(config, 'plugins', 'known_marketplaces.json'));
  const roots: SkillRoot[] = [];
  for (const [name, entries] of Object.entries(asFields(list.plugins))) {
    const offer = await readOffer(name, markets);
    for (const entry of [entries].flat().map(asFields)) {
      const path = asText(entry.installPath);
      if (!path || !isAbsolute(path)) continue;
      const project = asText(entry.projectPath);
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
  return { roots, warnings: [] };
}

/** What the marketplace says about a plugin named `plugin@marketplace`. */
async function readOffer(id: string, markets: Fields | undefined): Promise<Fields> {
  const at = id.lastIndexOf('@');
  const folder = asText(asFields(markets?.[id.slice(at + 1)]).installLocation);
  if (!folder || !isAbsolute(folder)) return {};
  const market = await readJson(join(folder, '.claude-plugin', 'marketplace.json'));
  const offers = [market?.plugins].flat().map(asFields);
  return offers.find((offer) => offer.name === id.slice(0, at)) ?? {};
}
