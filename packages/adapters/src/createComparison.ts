import { join } from 'node:path';
import { type BaseProject, compareFolder, type Repository } from '@harnessia/core';
import { comparePart, findLocked, type History } from './comparePart';
import { findModified } from './findModified';
import { hashPlugin } from './hashPlugin';
import { isInside } from './isInside';
import { listUpdates } from './listUpdates';
import type { Part } from './Part';
import { packageKey } from './packageKey';
import { readConfig } from './readConfig';
import { asFields } from './readJson';
import { readLock } from './readLock';

/**
 * Compares repositories with what a base offers, without the network nor APM. Its updates
 * have what only the server needs: see `toStartPart`.
 */
export function createComparison(base: Repository, all: Part[], whole: Part) {
  // The rest is in a form that is not known, as the base itself says.
  const parts = all.filter(({ place, kind }) => kind === 'server' || place);
  const histories = new Map<string, Promise<History>>();
  const keyOf = (part: Part, commit: string) => `${commit} ${part.id}`;

  return async function compareProject({
    id,
    path,
  }: Repository): Promise<BaseProject & { updates: Part[] }> {
    const lock = await readLock(path);
    if ('problem' in lock)
      return { repository: id, problem: lock.problem, parts: [], updates: [], extras: 0 };

    const files: [string, string][] = [];
    const modified = new Set<string>();
    const known = new Map<string, History>();
    for (const part of parts) {
      const locked = findLocked(part, lock);
      files.push(...(locked?.files ?? []));
      if (locked?.plugin) {
        const folder = join(path, locked.plugin.path);
        const isSame =
          (await isInside(folder, path)) &&
          (await hashPlugin(folder)) === locked.plugin.hash;
        if (!isSame) modified.add(locked.plugin.path);
      }
      const commit = locked?.commit;
      if (!part.isOwn || !part.place || !commit) continue;
      const key = keyOf(part, commit);
      // Many projects have the same one.
      const history =
        histories.get(key) ?? compareFolder(base.path, part.place.path, commit);
      histories.set(key, history);
      known.set(key, await history);
    }

    for (const file of await findModified(path, files)) modified.add(file);
    const { fields } = await readConfig(join(path, '.mcp.json'));
    const facts = {
      modified,
      servers: asFields(fields.mcpServers),
      historyOf: (part: Part, commit: string) => known.get(keyOf(part, commit)),
    };
    const states = parts.map((part) => comparePart(part, lock, facts));
    const baseKey = packageKey(base.url ?? '');
    const ofBase = new Set([
      baseKey,
      ...parts.map(({ place, name }) =>
        place ? packageKey(place.url, place.path) : name,
      ),
    ]);
    const direct = lock.packages.flatMap((one) => (one.isIndirect ? [] : one.key));
    return {
      repository: id,
      parts: states,
      updates: listUpdates(
        parts,
        states,
        facts.servers,
        direct.includes(baseKey) ? whole : undefined,
      ),
      extras: [...direct, ...lock.servers.keys()].filter((key) => !ofBase.has(key))
        .length,
    };
  };
}
