import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readTree } from './readTree';
import { commitAll, fingerprint, git, writeSkill } from './testing';

let repo: string;
beforeEach(async () => {
  repo = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-tree-')));
  git(repo, 'init', '-q');
});
afterEach(() => rm(repo, { recursive: true, force: true }));

it('reads a commit as it was, without touching the repository', async () => {
  await writeSkill(join(repo, 'skills', 'one'), 'first');
  const first = commitAll(repo);
  await writeSkill(join(repo, 'skills', 'one'), 'second');
  commitAll(repo);
  const before = await fingerprint(repo);

  const tree = await readTree(repo, first);
  expect(tree?.commit).toBe(first);
  expect(tree?.files.get('skills/one/SKILL.md')?.size).toBe(5);
  expect(await tree?.read('skills/one/SKILL.md')).toBe('first');
  expect(await fingerprint(repo)).toEqual(before);
});

it('does not know a commit that is not there, nor takes it for an option', async () => {
  await writeSkill(join(repo, 'one'));
  commitAll(repo);

  expect(await readTree(repo, 'nope')).toBeUndefined();
  expect(await readTree(repo, '--all')).toBeUndefined();
});

it.skipIf(process.platform === 'win32')(
  'follows the links of agents that stay inside, and says which ones do not',
  async () => {
    await writeSkill(join(repo, '.agents', 'skills', 'one'), 'shared');
    await mkdir(join(repo, '.claude'));
    await symlink('../.agents/skills', join(repo, '.claude', 'skills'));
    await writeFile(join(repo, 'AGENTS.md'), 'Be brief');
    await symlink('AGENTS.md', join(repo, 'CLAUDE.md'));
    await symlink('/etc/hosts', join(repo, '.mcp.json'));
    await symlink('../../..', join(repo, '.agents', 'skills', 'up'));
    const tree = await readTree(repo, commitAll(repo));

    expect(await tree?.read('.claude/skills/one/SKILL.md')).toBe('shared');
    expect(await tree?.read('CLAUDE.md')).toBe('Be brief');
    expect(tree?.files.has('.mcp.json')).toBe(false);
    expect([...(tree?.outside.keys() ?? [])]).toEqual(['.agents/skills/up', '.mcp.json']);
  },
);
