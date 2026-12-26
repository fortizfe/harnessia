import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readSkillDocument } from './readSkillDocument';
import { writeSkill } from './testing';

let base: string;

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'harnessia-'));
});

afterEach(() => rm(base, { recursive: true, force: true }));

const read = async (text: string) =>
  readSkillDocument(await writeSkill(join(base, 'one'), text));

describe('readSkillDocument', () => {
  it('gives the frontmatter as written and the text after it', async () => {
    expect(
      await read('---\r\nname: a\r\nmetadata:\r\n  v: 1.0\r\n---\r\n# T\r\n'),
    ).toEqual({
      metadata: 'name: a\nmetadata:\n  v: 1.0',
      body: '# T\n',
      invalidYaml: false,
    });
  });

  it('keeps an invalid frontmatter readable', async () => {
    expect(await read('---\nname: [broken\n---\nText')).toEqual({
      metadata: 'name: [broken',
      body: 'Text',
      invalidYaml: true,
    });
  });

  it('gives the whole text when the frontmatter is missing or never closed', async () => {
    expect(await read('Text')).toEqual({ body: 'Text', invalidYaml: false });
    expect(await read('---\nname: a\n\nText')).toEqual({
      body: '---\nname: a\n\nText',
      invalidYaml: true,
    });
  });

  it('gives nothing when the skill is gone', async () => {
    expect(await readSkillDocument(join(base, 'nowhere'))).toBeUndefined();
  });

  it('refuses a SKILL.md that links to another file', async () => {
    const dir = await writeSkill(join(base, 'two'));
    await writeFile(join(base, 'secret'), 'x');
    await rm(join(dir, 'SKILL.md'));
    await symlink(join(base, 'secret'), join(dir, 'SKILL.md'), 'file');

    await expect(readSkillDocument(dir)).rejects.toThrow('another name');
  });
});
