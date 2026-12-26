import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readSkillLock } from './readSkillLock';

let base: string;
let one: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-lock-')));
  one = join(base, 'skills', 'one');
  await mkdir(one, { recursive: true });
});

afterEach(() => rm(base, { recursive: true, force: true }));

const file = () => join(base, '.skill-lock.json');
const lock = (skills: unknown) =>
  writeFile(file(), JSON.stringify({ version: 3, skills }));
const entry = {
  source: 'you/skills',
  sourceType: 'github',
  sourceUrl: 'https://token@github.com/you/skills.git',
};

describe('readSkillLock', () => {
  it('reads the declared origin, without credentials', async () => {
    await lock({ one: entry });

    expect(await readSkillLock(one)).toEqual({
      kind: 'declared',
      name: 'you/skills',
      url: 'https://github.com/you/skills.git',
      file: file(),
    });
  });

  it('reads the folder it has in its repository', async () => {
    await lock({ one: { ...entry, skillPath: 'skills/one/SKILL.md' } });
    expect(await readSkillLock(one)).toMatchObject({ folder: 'skills/one' });

    await lock({ one: { ...entry, skillPath: 'SKILL.md' } });
    expect(await readSkillLock(one)).toMatchObject({ folder: '' });
  });

  it('recognises an entry that is a link to the skill', async () => {
    await symlink(one, join(base, 'skills', 'alias'), 'junction');
    await lock({ gone: entry, alias: entry });

    expect(await readSkillLock(one)).toMatchObject({ name: 'you/skills' });
  });

  it('never shows a credential kept in the source', async () => {
    await lock({ one: { source: 'https://user:secret@host.example/r.git' } });

    expect(JSON.stringify(await readSkillLock(one))).not.toContain('secret');
  });

  it.each([
    ['another skill', { two: entry }],
    ['no source', { one: {} }],
    ['a strange source', { one: { source: 3, sourceUrl: ['x'] } }],
    ['a strange entry', { one: null }],
    ['strange skills', null],
  ])('declares nothing for %s', async (_, skills) => {
    await lock(skills);

    expect(await readSkillLock(one)).toBeUndefined();
  });

  it('declares nothing without a readable file', async () => {
    expect(await readSkillLock(one)).toBeUndefined();
    await writeFile(file(), '{broken');
    expect(await readSkillLock(one)).toBeUndefined();
  });
});
