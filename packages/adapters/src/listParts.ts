import { join } from 'node:path';
import {
  findPublished,
  type Published,
  type Repository,
  type Skill,
  type StartPart,
} from '@harnessia/core';
import { apmReference } from './apmReference';
import { claudeFolder } from './claudeFolder';
import { describeServer } from './describeServer';
import { findPluginSource } from './findPluginSource';
import { readConfig } from './readConfig';
import { asFields } from './readJson';

/** With what APM needs to install it, which does not leave the server. */
export interface Part extends StartPart {
  reference?: string;
  server?: string[];
}

/** Skills at a time: each one runs several git processes. */
const BATCH = 8;
const NOT_KNOWN = 'Its address is not known, so nobody else could install it.';
const LATEST = 'Its last version, as the installed one was not written down.';

/** What a repository has that another could start with. No network. */
export async function listParts(
  source: Repository,
  target: Repository,
  skills: Skill[],
): Promise<Part[]> {
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  const taken = new Set(
    target.loaded.flatMap(({ scope, skill }) =>
      scope === 'project' ? (byId.get(skill)?.name ?? []) : [],
    ),
  );
  const own = new Set(
    source.loaded.flatMap(({ scope, state, skill }) =>
      (scope === 'project' || scope === 'personal') && state !== 'off' ? [skill] : [],
    ),
  );

  async function describe(skill: Skill): Promise<Part> {
    const { id, name, origin, realPath } = skill;
    const part = { id: `skill ${id}`, kind: 'skill' as const, name };
    if (taken.has(name)) return { ...part, reason: 'It is already there.' };
    if (origin.kind === 'repository')
      return { ...part, ...refer(await findPublished(origin.path, realPath)) };
    if (origin.kind !== 'declared' || !origin.url || origin.folder === undefined)
      return { ...part, ...refer(undefined) };
    return { ...part, ...refer({ url: origin.url, path: origin.folder }) };
  }

  const parts: Part[] = [];
  const some = [...own].flatMap((id) => byId.get(id) ?? []);
  for (let i = 0; i < some.length; i += BATCH)
    parts.push(...(await Promise.all(some.slice(i, i + BATCH).map(describe))));

  const there = new Set(
    target.harness.plugins.map((one) => one.state === 'on' && one.name),
  );
  for (const { name, state } of source.harness.plugins) {
    if (state !== 'on') continue;
    const part = { id: `plugin ${name}`, kind: 'plugin' as const, name };
    if (there.has(name)) parts.push({ ...part, reason: 'It is already on there.' });
    else parts.push({ ...part, ...refer(await findPluginSource(claudeFolder(), name)) });
  }

  const { fields } = await readConfig(join(source.path, '.mcp.json'));
  const known = new Set(target.harness.servers.map(({ name }) => name));
  for (const [name, server] of Object.entries(asFields(fields.mcpServers))) {
    const part = { id: `server ${name}`, kind: 'server' as const, name };
    const found = known.has(name)
      ? { reason: 'It is already there.' }
      : describeServer(name, server);
    if ('reason' in found) parts.push({ ...part, reason: found.reason });
    else {
      const { args, variables } = found;
      const note = `Its values are not copied. Set ${variables.join(', ')}.`;
      parts.push({ ...part, server: args, ...(variables.length > 0 && { note }) });
    }
  }
  return parts;
}

function refer(found: Published | { reason: string } | undefined) {
  if (!found) return { reason: NOT_KNOWN };
  if ('reason' in found) return found;
  const reference = apmReference(found);
  if (!reference) return { reason: 'APM cannot use the address it comes from.' };
  return { reference, ...(!found.commit && { note: LATEST }) };
}
