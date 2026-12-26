import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { addHarness } from './addHarness';
import type { AgentAdapter, Repository, Warning } from './model';

let base: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-')));
});

afterEach(() => rm(base, { recursive: true, force: true }));

const repository = (path: string): Repository => ({
  id: path,
  name: path,
  path,
  skills: [],
  loaded: [],
  harness: { isStarted: false, plugins: [], instructions: [], servers: [], hooks: [] },
});

const agent = (
  id: string,
  harness: Partial<Awaited<ReturnType<NonNullable<AgentAdapter['readHarness']>>>>,
): AgentAdapter => ({
  id,
  name: id,
  locate: async () => ({ roots: [], warnings: [] }),
  readHarness: async () => ({ instructions: [], ...harness }),
});

it('says which agents read each file, and its size', async () => {
  const shared = join(base, 'AGENTS.md');
  const own = join(base, 'GEMINI.md');
  await writeFile(shared, 'añ');
  await writeFile(own, '12345');
  const app = repository(base);

  await addHarness(
    [app],
    [
      agent('a', { instructions: [shared] }),
      agent('b', { instructions: [own, join(base, 'gone.md'), shared] }),
    ],
  );

  expect(app.harness.instructions).toEqual([
    { path: shared, size: 3, agents: ['a', 'b'] },
    { path: own, size: 5, agents: ['b'] },
  ]);
});

it('gives once a warning that is the same for every repository', async () => {
  const warning: Warning = { kind: 'unreadable', paths: ['/s'], message: 'Not valid' };
  const server = { name: 'db', type: 'stdio' as const, file: '/f' };
  const repositories = [repository('/one'), repository('/two')];

  const warnings = await addHarness(repositories, [
    agent('a', { servers: [server], warnings: [warning] }),
  ]);

  expect(warnings).toEqual([warning]);
  expect(repositories.map(({ harness }) => harness.servers)).toEqual([
    [server],
    [server],
  ]);
});
