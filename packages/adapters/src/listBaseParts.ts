import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  findPublished,
  lastCommit,
  type Repository,
  repositoryName,
} from '@harnessia/core';
import { exists } from './exists';
import { hideCredentials } from './hideCredentials';
import { inBatches } from './inBatches';
import type { Part } from './Part';
import { packageKey } from './packageKey';
import { asFields, asText } from './readJson';
import { readLock } from './readLock';
import { readReference } from './readReference';
import { readYaml } from './readYaml';
import { refer } from './refer';
import { serverPart } from './serverPart';

const NOT_FIXED = 'Its version is not fixed: APM takes the last one.';
const KINDS: Record<string, Part['kind']> = {
  claude_skill: 'skill',
  marketplace_plugin: 'plugin',
  agent_plugin: 'plugin',
};

/** What a repository with an `apm.yml` offers to others. No network. */
export async function listBaseParts({
  path: root,
  url = '',
}: Repository): Promise<Part[]> {
  const manifest = await readYaml(join(root, 'apm.yml'));
  const lock = await readLock(root);
  const { apm, mcp } = asFields(manifest?.dependencies);
  const locked = new Map(
    'packages' in lock ? lock.packages.map((one) => [one.key, one]) : [],
  );

  const skills = await inBatches(await findSkills(root), async (path): Promise<Part> => {
    const folder = join(root, path);
    return {
      id: `skill ${path}`,
      kind: 'skill',
      name: path.slice(path.lastIndexOf('/') + 1),
      ...refer(await findPublished(root, folder), NOT_FIXED),
      isOwn: true,
      place: { url, path, commit: await lastCommit(root, folder) },
    };
  });

  const packages = asList(apm).map((dependency): Part => {
    const found = readReference(dependency);
    if (!found) {
      const { git, path } = asFields(dependency);
      const name = hideCredentials(
        asText(dependency) ?? asText(git) ?? asText(path) ?? 'Unknown',
      );
      const reason = 'Harnessia does not know this way to name a package.';
      return { id: `package ${name}`, kind: 'package', name, reason };
    }
    const key = packageKey(found.url, found.path);
    const entry = locked.get(key);
    const place = { ...found, commit: entry?.commit ?? found.commit };
    return {
      id: `package ${key}`,
      kind: KINDS[entry?.type ?? ''] ?? 'package',
      name: (found.path || (repositoryName(found.url) ?? key)).replace(/.*\//, ''),
      ...refer(place, NOT_FIXED),
      place,
    };
  });

  const servers = asList(mcp).map((server): Part => {
    const fields = asFields(server);
    const name = hideCredentials(asText(server) ?? asText(fields.name) ?? '');
    if (fields.registry === false)
      return {
        ...serverPart(name, { ...fields, type: fields.transport ?? fields.type }),
        // Only what is compared: the rest may have a secret.
        declared: { url: fields.url, command: fields.command, args: fields.args },
      };
    const part = { id: `server ${name}`, kind: 'server' as const, name };
    if (!/^\w[\w./-]*$/.test(name))
      return { ...part, reason: 'Its name cannot go in a command.' };
    // Its values could be secrets, and there is no command for the rest.
    return Object.keys(fields).some((key) => key !== 'name')
      ? { ...part, reason: 'It changes a server of the registry. Add it by hand.' }
      : { ...part, server: ['--mcp', name] };
  });

  // The same one twice would be the same choice.
  const parts = [...skills, ...packages, ...servers];
  return [...new Map(parts.map((part) => [part.id, part])).values()];
}

const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** APM only looks in `.apm` when there are none in `skills`. */
async function findSkills(root: string): Promise<string[]> {
  for (const folder of ['skills', '.apm/skills']) {
    const names = await readdir(join(root, folder)).catch(() => []);
    const found: string[] = [];
    for (const name of names.sort())
      if (await exists(join(root, folder, name, 'SKILL.md')))
        found.push(`${folder}/${name}`);
    if (found.length > 0) return found;
  }
  return [];
}
