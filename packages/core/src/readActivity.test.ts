import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readRepository } from './readRepository';
import { fingerprint, git } from './testing';

const now = Date.parse('2026-06-15T12:00:00Z');
let base: string;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now });
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-activity-')));
  git(base, 'init', '-q', '-b', 'main', 'repo');
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await rm(base, { recursive: true, force: true });
});

/** A commit from some days ago. */
function commit(days: number, ...more: string[]) {
  vi.stubEnv('GIT_COMMITTER_DATE', new Date(now - days * 864e5).toISOString());
  git(join(base, 'repo'), 'commit', '-qm', 'x', '--allow-empty', ...more);
}
const read = async (name = 'repo') => (await readRepository(join(base, name), [])).state;
/** The weeks that have commits: how many weeks ago, and how many commits. */
const busy = (weeks: number[] = []) =>
  weeks.flatMap((count, i) => (count ? [[weeks.length - 1 - i, count]] : []));

it('counts the commits of each of the last 52 weeks, oldest first', async () => {
  for (const days of [400, 364.1, 363.9, 14.1, 13.9, 7.1, 6.9, 0]) commit(days);

  const activity = (await read())?.activity;

  expect(activity).toHaveLength(52);
  expect(busy(activity)).toEqual([
    [51, 1],
    [2, 1],
    [1, 2],
    [0, 2],
  ]);
});

it('goes by the date of the commit, not of its author', async () => {
  commit(20, '--date=2020-01-01T00:00:00Z');
  expect(busy((await read())?.activity)).toEqual([[2, 1]]);
});

it('takes a commit from the future as one of this week', async () => {
  commit(-30);
  expect(busy((await read())?.activity)).toEqual([[0, 1]]);
});

it('counts only the current branch', async () => {
  commit(3);
  git(join(base, 'repo'), 'switch', '-qc', 'other');
  commit(2);
  git(join(base, 'repo'), 'switch', '-q', 'main');
  expect(busy((await read())?.activity)).toEqual([[0, 1]]);
});

it('is all zeros when the last commit is old, and missing when there is none', async () => {
  expect(await read()).not.toHaveProperty('activity');
  commit(500);
  expect((await read())?.activity).toEqual(Array(52).fill(0));
});

it('is missing in a shallow clone, which would give a wrong count', async () => {
  for (const days of [3, 2, 1]) commit(days);
  const url = pathToFileURL(join(base, 'repo')).href;
  git(base, 'clone', '-q', '--depth', '2', url, 'shallow');

  const state = await read('shallow');

  expect(state?.commit?.subject).toBe('x');
  expect(state).not.toHaveProperty('activity');
});

it('keeps what else is known when the history is damaged', async () => {
  for (const days of [3, 2, 1]) commit(days);
  const first = git(join(base, 'repo'), 'rev-list', '--max-parents=0', 'HEAD');
  const object = join('objects', first.slice(0, 2), first.slice(2));
  await rm(join(base, 'repo', '.git', object), { force: true });

  const state = await read();

  expect([state?.branch, state?.commit?.subject]).toEqual(['main', 'x']);
  expect(state).not.toHaveProperty('activity');
});

it('writes nothing in the repository', async () => {
  commit(1);
  const before = await fingerprint(join(base, 'repo'));
  await read();
  expect(await fingerprint(join(base, 'repo'))).toEqual(before);
});
