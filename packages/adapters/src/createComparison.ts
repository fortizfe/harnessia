import { join } from 'node:path';
import { type BaseProject, compareFolder, type Repository } from '@harnessia/core';
import { comparePart, findLocked, type History } from './comparePart';
import { findModified } from './findModified';
import type { Part } from './Part';
import { packageKey } from './packageKey';
import { readConfig } from './readConfig';
import { asFields } from './readJson';
import { readLock } from './readLock';

/** Compares repositories with what a base offers, without the network nor APM. */
export function createComparison(base: Repository, all: Part[]) {
  // What is said about the others is with the base itself.
  const parts = all.filter(({ place, kind, reason }) =>
    kind === 'server' ? !reason : place,
  );
  const histories = new Map<string, Promise<History>>();
  const keyOf = (part: Part, commit: string) => `${commit} ${part.id}`;

  return async function compareProject({ id, path }: Repository): Promise<BaseProject> {
    const lock = await readLock(path);
    if ('problem' in lock)
      return { repository: id, problem: lock.problem, parts: [], extras: 0 };

    const files: [string, string][] = [];
    const known = new Map<string, History>();
    for (const part of parts) {
      const locked = findLocked(part, lock);
      files.push(...(locked?.files ?? []));
      const commit = locked?.commit;
      if (!part.isOwn || !part.place || !commit) continue;
      const key = keyOf(part, commit);
      // Many projects have the same one.
      const history =
        histories.get(key) ?? compareFolder(base.path, part.place.path, commit);
      histories.set(key, history);
      known.set(key, await history);
    }

    const { fields } = await readConfig(join(path, '.mcp.json'));
    const facts = {
      modified: await findModified(path, files),
      servers: asFields(fields.mcpServers),
      historyOf: (part: Part, commit: string) => known.get(keyOf(part, commit)),
    };
    const ofBase = new Set([
      packageKey(base.url ?? ''),
      ...parts.map(({ place, name }) =>
        place ? packageKey(place.url, place.path) : name,
      ),
    ]);
    const direct = lock.packages.flatMap((one) => (one.isIndirect ? [] : one.key));
    return {
      repository: id,
      parts: parts.map((part) => comparePart(part, lock, facts)),
      extras: [...direct, ...lock.servers.keys()].filter((key) => !ofBase.has(key))
        .length,
    };
  };
}
