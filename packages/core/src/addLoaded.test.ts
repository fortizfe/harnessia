import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AgentAdapter, LoadedState, SkillRoot } from './model';
import { scan } from './scan';
import { git, writeSkill } from './testing';

let base: string;
let app: string;
let other: string;
let roots: SkillRoot[];

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-loaded-')));
  app = join(base, 'app');
  other = join(base, 'other');
  for (const repository of [app, other]) {
    await mkdir(repository, { recursive: true });
    git(repository, 'init', '-q');
  }
  await writeSkill(join(base, 'home', 'mine'));
  roots = [{ path: join(base, 'home'), scope: 'personal' }];
});

afterEach(() => rm(base, { recursive: true, force: true }));

async function loadedIn(
  path: string,
  readStates?: AgentAdapter['readStates'],
  repositories = [app, other],
) {
  const located = { roots, repositories, warnings: [] };
  const result = await scan([
    { id: 'test', name: 'Agent', locate: async () => located, readStates },
  ]);
  const names = new Map(result.skills.map(({ id, name }) => [id, name]));
  const loaded = result.repositories
    .find((repository) => repository.path === path)
    ?.loaded.map(({ skill, ...rest }) => ({ name: names.get(skill), ...rest }));
  return { loaded, warnings: result.warnings };
}

async function projectSkill(project: string, name: string) {
  const path = join(project, '.claude', 'skills');
  await writeSkill(join(path, name));
  roots.push({ path, scope: 'project', project });
}

describe('skills loaded in a repository', () => {
  it('are the ones for every project and its own, not those of another', async () => {
    await projectSkill(app, 'ours');
    await projectSkill(other, 'theirs');

    expect((await loadedIn(app)).loaded).toEqual([
      { name: 'mine', agent: 'test', scope: 'personal' },
      { name: 'ours', agent: 'test', scope: 'project' },
    ]);
  });

  it('appear once when two installations say the same', async () => {
    roots.push({ path: join(base, 'home'), scope: 'personal' });

    expect((await loadedIn(app)).loaded).toHaveLength(1);
  });

  it('cost what the model sees of them in each state', async () => {
    const roomy = '---\nname: abcdefghi\ndescription: abcdefghijklmnopqr\n---\n';
    await writeSkill(join(base, 'home', 'mine'), roomy);
    const costs = [];
    for (const state of ['on', 'name-only', 'user-invocable-only', 'off', undefined]) {
      const stateOf = () => ({ state }) as LoadedState;
      const { loaded } = await loadedIn(app, async () => ({ stateOf, warnings: [] }));
      costs.push(loaded?.[0]?.tokens);
    }

    expect(costs).toEqual([10, 4, 0, 0, undefined]);
  });

  it('say the folder they are limited to', async () => {
    await projectSkill(join(app, 'packages', 'web'), 'nested');

    expect((await loadedIn(app)).loaded).toContainEqual({
      name: 'nested',
      agent: 'test',
      scope: 'project',
      folder: 'packages/web',
    });
  });

  it('belong to the innermost repository', async () => {
    const inner = join(app, 'vendor', 'inner');
    await mkdir(inner, { recursive: true });
    git(inner, 'init', '-q');
    await projectSkill(inner, 'nested');
    const all = [app, inner];

    expect((await loadedIn(app, undefined, all)).loaded).toHaveLength(1);
    expect((await loadedIn(inner, undefined, all)).loaded).toHaveLength(2);
  });

  it('are found when the project was written through a link', async () => {
    await projectSkill(app, 'ours');
    await symlink(app, join(base, 'link'), 'junction');
    for (const root of roots) if (root.project) root.project = join(base, 'link');

    expect((await loadedIn(app)).loaded).toHaveLength(2);
  });

  it('have the state that the agent gives, with one warning for each file', async () => {
    const warning = { kind: 'unreadable' as const, paths: ['x'], message: 'Not valid' };
    const { loaded, warnings } = await loadedIn(app, async (repository) => ({
      stateOf: (name) => ({ state: 'off', decidedBy: `${repository} ${name}` }),
      warnings: [warning],
    }));

    expect(loaded).toMatchObject([{ state: 'off', decidedBy: `${app} mine` }]);
    expect(warnings).toEqual([warning]);
  });
});
