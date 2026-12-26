import { join } from 'node:path';
import type { Published } from '@harnessia/core';
import { readOffer } from './readInstalledPlugins';
import { asFields, asText, readJson } from './readJson';

const onGitHub = (repo: unknown) =>
  asText(repo) && `https://github.com/${String(repo)}.git`;

/** Where Claude Code took an installed plugin from, if its marketplace says it. */
export async function findPluginSource(
  config: string,
  plugin: string,
): Promise<Published | undefined> {
  const folder = join(config, 'plugins');
  const markets = await readJson(join(folder, 'known_marketplaces.json'));
  const list = await readJson(join(folder, 'installed_plugins.json'));
  const entries = [asFields(list?.plugins)[plugin]].flat().map(asFields);
  const commit = entries.map((entry) => asText(entry.gitCommitSha)).find(Boolean);
  const { source } = await readOffer(plugin, markets);

  // In the marketplace itself, or in another repository.
  const isInside = typeof source === 'string';
  const place = asFields(
    isInside
      ? asFields(markets?.[plugin.slice(plugin.lastIndexOf('@') + 1)]).source
      : source,
  );
  const url = onGitHub(place.repo) ?? asText(place.url);
  if (!url) return undefined;
  const path = (isInside ? source : (asText(place.path) ?? ''))
    .replace(/^\.?\/*/, '')
    .replace(/\/+$/, '');
  return { url, path, ...(commit && { commit }) };
}
