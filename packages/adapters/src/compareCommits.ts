import { isDeepStrictEqual } from 'node:util';
import { findGitProblem, type McpServer, readTree } from '@harnessia/core';
import { sum } from '@harnessia/core/sum';
import {
  type CommitHarness,
  readCommitHarness,
  SERVERS,
  SETTINGS,
} from './readCommitHarness';
import { asFields } from './readJson';

export type Change = 'added' | 'changed' | 'removed';

/** What is different for agents in a commit. It has no command, address nor variable. */
export interface HarnessChanges {
  /** Commits. */
  from: string;
  to: string;
  skills: { name: string; folder: string; change: Change }[];
  /** Estimate of what is added to every session of Claude Code. Missing if not known. */
  tokens?: number;
  instructions: { path: string; change: Change; bytes: number }[];
  servers: { name: string; type?: McpServer['type']; change: Change }[];
  hooks: { event: string; change: Change }[];
  /** `isOn` is missing when the repository no longer says it. */
  plugins: { name: string; isOn?: boolean }[];
  /** Whether those of Claude Code are different. */
  permissions: boolean;
  /** Files that could not be compared. */
  unread: string[];
}

/** Compares what a repository has for agents in two commits. Changes nothing in it. */
export async function compareCommits(
  repository: string,
  from: string,
  to: string,
): Promise<HarnessChanges | { problem: string }> {
  const problem = await findGitProblem();
  if (problem) return { problem };
  const [before, after] = await Promise.all([
    readTree(repository, from),
    readTree(repository, to),
  ]);
  if (!before || !after)
    return {
      problem: `"${before ? to : from}" is not a commit of this clone. A shallow clone may not have it: "git fetch --unshallow" gets the rest.`,
    };
  return compare(await readCommitHarness(before), await readCommitHarness(after));
}

function compare(before: CommitHarness, after: CommitHarness): HarnessChanges {
  const isKnown = (path: string) => !before.unread.has(path) && !after.unread.has(path);
  const settings = (name: string) =>
    isKnown(SETTINGS) ? [before, after].map((one) => one.settings[name]) : [{}, {}];

  const [hooksBefore, hooksAfter] = settings('hooks').map(toMap);
  const [pluginsBefore, pluginsAfter] = settings('enabledPlugins').map(toMap);
  const [permissionsBefore, permissionsAfter] = settings('permissions');
  const tokensOf = ({ skills }: CommitHarness) =>
    sum([...skills.values()].map(({ tokens }) => tokens));

  return {
    from: before.commit,
    to: after.commit,
    skills: findChanges(before.skills, after.skills).map(([folder, change, one]) => ({
      name: one.name,
      folder,
      change,
    })),
    ...(isKnown(SETTINGS) && { tokens: tokensOf(after) - tokensOf(before) }),
    instructions: findChanges(before.instructions, after.instructions).map(
      ([path, change]) => ({
        path,
        change,
        bytes:
          (after.instructions.get(path)?.size ?? 0) -
          (before.instructions.get(path)?.size ?? 0),
      }),
    ),
    servers: isKnown(SERVERS)
      ? findChanges(before.servers, after.servers).map(([name, change, { type }]) => ({
          name,
          ...(type && { type }),
          change,
        }))
      : [],
    hooks: findChanges(hooksBefore, hooksAfter).map(([event, change]) => ({
      event,
      change,
    })),
    plugins: findChanges(pluginsBefore, pluginsAfter).map(([name]) => {
      const isOn = pluginsAfter?.get(name);
      return { name, ...(typeof isOn === 'boolean' && { isOn }) };
    }),
    permissions: !isDeepStrictEqual(permissionsBefore, permissionsAfter),
    // One that was already like that is not news.
    unread: findChanges(before.unread, after.unread).map(([path]) => path),
  };
}

const toMap = (fields: unknown) => new Map(Object.entries(asFields(fields)));

/** What is not the same, in order, with how it is now or how it was if it is gone. */
function findChanges<T>(
  before: Map<string, T> = new Map(),
  after: Map<string, T> = new Map(),
): [key: string, change: Change, value: T][] {
  const changes: [string, Change, T][] = [];
  for (const [key, value] of after) {
    if (!before.has(key)) changes.push([key, 'added', value]);
    else if (!isDeepStrictEqual(before.get(key), value))
      changes.push([key, 'changed', value]);
  }
  for (const [key, value] of before)
    if (!after.has(key)) changes.push([key, 'removed', value]);
  return changes.sort(([a], [b]) => (a < b ? -1 : 1));
}
