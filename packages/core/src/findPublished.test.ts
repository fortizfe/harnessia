import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { findPublished } from './findPublished';

let base: string;
let root: string;
let skill: string;

const git = (...args: string[]) => {
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
  return execFileSync('git', ['-C', root, ...identity, ...args], {
    encoding: 'utf8',
  }).trim();
};

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-published-')));
  root = join(base, 'repo');
  skill = join(root, 'skills', 'one');
  await mkdir(skill, { recursive: true });
  await writeFile(join(skill, 'SKILL.md'), 'one');
  execFileSync('git', ['init', '-q', '--bare', join(base, 'server.git')]);
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'one');
});
afterEach(() => rm(base, { recursive: true, force: true }));

it('gives the commit that changed the folder, once it is pushed', async () => {
  expect(await findPublished(root, skill)).toEqual({
    reason: 'This repository has no remote.',
  });

  const commit = git('rev-parse', 'HEAD');
  git('remote', 'add', 'origin', join(base, 'server.git'));
  expect(await findPublished(root, skill)).toEqual({
    reason: 'Its last commit is not pushed.',
  });

  git('push', '-q', 'origin', 'main');
  git('remote', 'set-url', 'origin', 'https://user:secret@github.com/you/skills.git');
  await writeFile(join(root, 'other.md'), 'x');
  git('add', '-A');
  git('commit', '-qm', 'another folder, not pushed');
  expect(await findPublished(root, skill)).toEqual({
    url: 'https://github.com/you/skills.git',
    commit,
    path: 'skills/one',
  });

  await writeFile(join(skill, 'new.md'), 'x');
  expect(await findPublished(root, skill)).toEqual({
    reason: 'It has changes that are not committed.',
  });
});
