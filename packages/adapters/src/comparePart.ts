import { isDeepStrictEqual } from 'node:util';
import type { compareFolder, PartState } from '@harnessia/core';
import type { Part } from './Part';
import { packageKey } from './packageKey';
import type { Fields } from './readJson';
import type { Lock, Locked } from './readLock';

export type History = Awaited<ReturnType<typeof compareFolder>>;

export interface Facts {
  /** Files and plugins of the project that are not as they were installed. */
  modified: Set<string>;
  /** The MCP servers that Claude Code finds in the project. */
  servers: Fields;
  /** How the folder of a part of the base was in the commit that is installed. */
  historyOf: (part: Part, commit: string) => History | undefined;
}

/** The package that brought a part of the base, with only the files of that part. */
export function findLocked(part: Part, lock: Lock): Locked | undefined {
  if (!part.place) return undefined;
  const { url, path } = part.place;
  const own = lock.packages.find(({ key }) => key === packageKey(url, path));
  if (own || !part.isOwn) return own;
  // The whole base is installed.
  const whole = lock.packages.find(({ key }) => key === packageKey(url));
  const files = whole?.files.filter(([file]) => file.includes(`/skills/${part.name}/`));
  return whole && files?.length ? { ...whole, files } : undefined;
}

/** A part of the base in a project. It reads nothing: `facts` has it all. */
export function comparePart(part: Part, lock: Lock, facts: Facts): PartState {
  if (part.kind === 'server') return compareServer(part, lock, facts);
  const locked = findLocked(part, lock);
  if (!locked) return { part: part.id, isMissing: true };
  const paths = locked.files.map(([path]) => path);
  if (locked.plugin) paths.push(locked.plugin.path);
  const modified = paths.filter((path) => facts.modified.has(path));
  return {
    part: part.id,
    ...compareVersion(part, locked, facts),
    ...(modified.length > 0 && { modified }),
  };
}

function compareVersion(part: Part, locked: Locked, facts: Facts) {
  const { commit, ref, type, plugin } = locked;
  const expected = part.place?.commit;
  if (!commit) return { unknown: 'Its commit is not written down.' };
  if (part.isOwn) {
    const history = facts.historyOf(part, commit);
    if (history === 'same') return {};
    if (history === 'older' && expected)
      return { outdated: { installed: commit, expected } };
    if (history === 'other-branch')
      return { unknown: 'It comes from another branch of the base.' };
    return { unknown: 'Its commit is not in your copy of the base. Update it with Git.' };
  }
  if (!expected) return { unknown: 'The base does not fix its version.' };
  const installed = /^[0-9a-f]{40,64}$/.test(expected) ? commit : (ref ?? commit);
  if (installed !== expected) return { outdated: { installed, expected } };
  return type?.endsWith('_plugin') && !plugin
    ? { unknown: 'APM did not write down its files.' }
    : {};
}

function compareServer({ id, name, declared }: Part, lock: Lock, facts: Facts) {
  const installed = lock.servers.get(name);
  if (!installed) return { part: id, isMissing: true };
  // One of the registry has nothing else to compare.
  const isOld = declared && !isSameServer(declared, installed);
  const own = facts.servers[name] as Fields | undefined;
  const isChanged =
    lock.claudeServers.includes(name) &&
    (!own || (installed.registry === false && !isSameServer(installed, own)));
  return {
    part: id,
    ...(isOld && {
      outdated: { installed: 'another definition', expected: 'that of the base' },
    }),
    ...(isChanged && { modified: ['.mcp.json'] }),
  };
}

/** Not its variables nor its headers, which each one sets. */
const isSameServer = (a: Fields, b: Fields) =>
  ['url', 'command', 'args'].every((key) =>
    isDeepStrictEqual([a[key] ?? []].flat(), [b[key] ?? []].flat()),
  );
