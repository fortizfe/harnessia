import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hashFolder } from './hashFolder';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'harnessia-hash-'));
  await writeFile(join(dir, 'SKILL.md'), 'text\n');
  await mkdir(join(dir, 'scripts'));
  await writeFile(join(dir, 'scripts', 'run.sh'), 'echo\n');
});

afterEach(() => rm(dir, { recursive: true, force: true }));

describe('hashFolder', () => {
  it('gives the same value on every system', async () => {
    // Computed outside Harnessia: see the format in hashFolder.ts.
    expect(await hashFolder(dir)).toBe(
      '4948b4f24d1fd5c7434815be52dcadbba70f632b8c96359f6d1651ed0836fc84',
    );
  });

  it('changes with the content, a name or a new file', async () => {
    const seen = new Set([await hashFolder(dir)]);
    await writeFile(join(dir, 'SKILL.md'), 'other\n');
    seen.add(await hashFolder(dir));
    await writeFile(join(dir, 'extra.md'), '');
    seen.add(await hashFolder(dir));
    await rm(join(dir, 'extra.md'));
    await writeFile(join(dir, 'extra2.md'), '');
    seen.add(await hashFolder(dir));

    expect(seen.size).toBe(4);
  });

  it('ignores what the system or the tools add', async () => {
    const before = await hashFolder(dir);
    await writeFile(join(dir, '.DS_Store'), 'x');
    await writeFile(join(dir, 'scripts', 'Thumbs.db'), 'x');
    await mkdir(join(dir, 'node_modules'));
    await writeFile(join(dir, 'node_modules', 'a.js'), 'x');
    await mkdir(join(dir, '.git'));
    await writeFile(join(dir, '.git', 'HEAD'), 'x');

    expect(await hashFolder(dir)).toBe(before);
  });

  it('never follows links, so a loop cannot hang it', async () => {
    const before = await hashFolder(dir);
    await symlink(dir, join(dir, 'loop'), 'junction');

    expect(await hashFolder(dir)).not.toBe(before);
  });
});
