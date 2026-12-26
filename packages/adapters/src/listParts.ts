import { join } from 'node:path';
import { findPublished, type Repository, type Skill } from '@harnessia/core';
import { claudeFolder } from './claudeFolder';
import { findPluginSource } from './findPluginSource';
import { inBatches } from './inBatches';
import { listBaseParts } from './listBaseParts';
import type { Part } from './Part';
import { readConfig } from './readConfig';
import { asFields } from './readJson';
import { refer } from './refer';
import { serverPart } from './serverPart';

const LATEST = 'Its last version, as the installed one was not written down.';

/** What a repository has that another could start with. No network. */
export async function listParts(
  source: Repository,
  target: Repository,
  skills: Skill[],
  /** Then it offers what its `apm.yml` says, not what it loads. */
  isBase: boolean,
): Promise<Part[]> {
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  const names = {
    skill: target.loaded.flatMap(({ scope, skill }) =>
      scope === 'project' ? (byId.get(skill)?.name ?? []) : [],
    ),
    plugin: target.harness.plugins.flatMap((one) => (one.state === 'on' ? one.name : [])),
    package: [],
    server: target.harness.servers.map(({ name }) => name),
  };
  const parts = await (isBase
    ? listBaseParts(source.path)
    : listLoadedParts(source, byId));
  return parts.map((part) => {
    const { id, kind, name } = part;
    const isThere = (names[kind] as string[]).includes(name);
    return isThere ? { id, kind, name, reason: 'It is already there.' } : part;
  });
}

async function listLoadedParts(
  source: Repository,
  byId: Map<string, Skill>,
): Promise<Part[]> {
  const own = new Set(
    source.loaded.flatMap(({ scope, state, skill }) =>
      (scope === 'project' || scope === 'personal') && state !== 'off' ? [skill] : [],
    ),
  );
  const skills = await inBatches(
    [...own].flatMap((id) => byId.get(id) ?? []),
    async ({ id, name, origin, realPath }): Promise<Part> => {
      const declared =
        origin.kind === 'declared' && origin.url && origin.folder !== undefined
          ? { url: origin.url, path: origin.folder }
          : undefined;
      const found =
        origin.kind === 'repository'
          ? await findPublished(origin.path, realPath)
          : declared;
      return { id: `skill ${id}`, kind: 'skill', name, ...refer(found, LATEST) };
    },
  );

  const plugins = await inBatches(
    source.harness.plugins.filter(({ state }) => state === 'on'),
    async ({ name }): Promise<Part> => ({
      id: `plugin ${name}`,
      kind: 'plugin',
      name,
      ...refer(await findPluginSource(claudeFolder(), name), LATEST),
    }),
  );

  const { fields } = await readConfig(join(source.path, '.mcp.json'));
  const servers = Object.entries(asFields(fields.mcpServers)).map(([name, server]) =>
    serverPart(name, server),
  );
  return [...skills, ...plugins, ...servers];
}
