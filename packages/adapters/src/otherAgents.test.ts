import { mkdir, mkdtemp, realpath, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adapters } from './index';

let home: string;
let code: string;

beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-agents-')));
  code = join(home, 'code');
  await mkdir(code);
  vi.stubEnv('HOME', home);
  vi.stubEnv('USERPROFILE', home);
  vi.stubEnv('COPILOT_HOME', undefined);
  vi.stubEnv('CLAUDE_CONFIG_DIR', undefined);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

const add = (...path: string[]) => mkdir(join(home, ...path), { recursive: true });

async function locate(id: string, folders = [code]) {
  const adapter = adapters.find((one) => one.id === id);
  if (!adapter) throw new Error(`No ${id}`);
  const { roots, isConfigured } = await adapter.locate(folders);
  const paths = roots.map(({ path, scope }) => [
    scope,
    path.slice(home.length + 1).replaceAll('\\', '/'),
  ]);
  return { paths, isConfigured };
}

describe('skills of the other agents', () => {
  it.each([
    ['codex', '.codex', ['.agents']],
    ['copilot', '.copilot', ['.copilot', '.agents']],
    ['gemini', '.gemini', ['.gemini', '.agents']],
    ['cursor', '.cursor', ['.agents', '.cursor', '.claude', '.codex']],
  ])('of the user, for %s, are where its documentation says', async (id, own, all) => {
    await add(own);

    expect(await locate(id)).toEqual({
      paths: all.map((folder) => ['personal', `${folder}/skills`]),
      isConfigured: true,
    });
  });

  it.each([
    ['codex', ['.agents']],
    ['copilot', ['.agents', '.github']],
    ['gemini', ['.agents', '.gemini']],
    ['cursor', ['.agents', '.codex', '.cursor']],
  ])('of a project, for %s, count even if it is not set up', async (id, all) => {
    for (const folder of [
      '.agents',
      '.claude',
      '.codex',
      '.cursor',
      '.gemini',
      '.github',
    ])
      await add('code', 'app', folder, 'skills');

    expect(await locate(id)).toEqual({
      paths: all.map((folder) => ['project', `code/app/${folder}/skills`]),
      isConfigured: false,
    });
  });

  it('are also those of Claude Code when the agent that reads them is set up', async () => {
    await add('.copilot');
    await add('code', 'app', '.claude', 'skills');

    expect((await locate('copilot')).paths).toContainEqual([
      'project',
      'code/app/.claude/skills',
    ]);
  });

  it('follow COPILOT_HOME', async () => {
    await add('elsewhere');
    vi.stubEnv('COPILOT_HOME', join(home, 'elsewhere'));

    expect((await locate('copilot')).paths).toContainEqual([
      'personal',
      'elsewhere/skills',
    ]);
  });

  it('do not hide a repository that the folder of the user links to', async () => {
    await add('code', 'mine', '.git');
    await symlink(join(code, 'mine'), join(home, '.agents'), 'junction');

    const [claude] = adapters;
    expect((await claude?.locate([code]))?.repositories).toEqual([join(code, 'mine')]);
  });

  it('leave out what Claude Code syncs in the folder it shares with Cursor', async () => {
    await add('.cursor');
    const { roots = [] } =
      (await adapters.find(({ id }) => id === 'cursor')?.locate([code])) ?? {};

    const shared = roots.find(({ path }) => path === join(home, '.claude', 'skills'));
    expect(shared?.skip).toEqual(['synced']);
  });

  it('of the user are not those of a project when the whole home is searched', async () => {
    await add('.codex');
    await add('.agents', 'skills');
    await add('.gemini', 'extensions', 'x', '.agents', 'skills');

    expect((await locate('codex', [home])).paths).toEqual([
      ['personal', '.agents/skills'],
    ]);
  });
});
