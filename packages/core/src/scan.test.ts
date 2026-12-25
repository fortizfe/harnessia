import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AgentAdapter } from './model';
import { scan } from './scan';

let base: string;
let skills: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-')));
  skills = join(base, 'skills');
  await mkdir(skills);
});

afterEach(() => rm(base, { recursive: true, force: true }));

const adapter = (root = skills): AgentAdapter => ({
  id: 'test-agent',
  locate: async () => [{ path: root, scope: 'personal', skip: ['synced'] }],
});

async function skill(dir: string, content = '---\ndescription: d\n---\n') {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'SKILL.md'), content);
  return dir;
}

const link = (target: string, path: string) => symlink(target, path, 'dir');

/** Content, modification time and link target of every entry, without following links. */
async function fingerprint(path: string): Promise<string[]> {
  const stats = await lstat(path);
  const own = `${path} ${stats.mtimeMs}`;
  if (stats.isSymbolicLink()) return [`${own} -> ${await readlink(path)}`];
  if (stats.isFile()) return [`${own} ${await readFile(path, 'utf8')}`];
  const children = await readdir(path);
  const nested = await Promise.all(
    children.sort().map((c) => fingerprint(join(path, c))),
  );
  return [own, ...nested.flat()];
}

describe('scan', () => {
  it('lists each skill with its real path and installation', async () => {
    await skill(join(skills, 'b'));
    await skill(join(skills, 'a'), '---\nname: alpha\ndescription: First\n---\n');

    const result = await scan([adapter()]);

    expect(result.warnings).toEqual([]);
    expect(result.skills.map((s) => s.name)).toEqual(['alpha', 'b']);
    expect(result.skills[0]).toMatchObject({
      name: 'alpha',
      summary: 'First',
      realPath: join(skills, 'a'),
      installations: [
        { path: join(skills, 'a'), agent: 'test-agent', scope: 'personal' },
      ],
      origin: { kind: 'unknown' },
    });
  });

  it('shows the link path and the real path of a linked skill', async () => {
    const real = await skill(join(base, 'repo', 'one'));
    await link(real, join(skills, 'one'));

    const [found] = (await scan([adapter()])).skills;

    expect(found?.realPath).toBe(real);
    expect(found?.installations.map((i) => i.path)).toEqual([join(skills, 'one')]);
  });

  it('follows a skills folder that is itself a link', async () => {
    const real = await skill(join(base, 'repo', 'skills', 'one'));
    const linked = join(base, 'linked');
    await link(join(base, 'repo', 'skills'), linked);

    const [found] = (await scan([adapter(linked)])).skills;

    expect(found?.realPath).toBe(real);
    expect(found?.installations[0]?.path).toBe(join(linked, 'one'));
  });

  it('merges several links to the same skill', async () => {
    const real = await skill(join(base, 'repo', 'one'));
    await link(real, join(skills, 'first'));
    await link(real, join(skills, 'second'));

    const result = await scan([adapter()]);

    expect(result.skills).toHaveLength(1);
    expect(result.skills[0]?.installations.map((i) => i.path)).toEqual([
      join(skills, 'first'),
      join(skills, 'second'),
    ]);
    expect(result.warnings).toEqual([]);
  });

  it('keeps different skills with the same name and relates them', async () => {
    const one = await skill(join(skills, 'one'), '---\nname: same\n---\n');
    const two = await skill(join(skills, 'two'), '---\nname: same\n---\n');

    const result = await scan([adapter()]);

    expect(result.skills).toHaveLength(2);
    expect(result.warnings).toMatchObject([
      { kind: 'duplicate-name', paths: [one, two] },
    ]);
  });

  it('warns about broken and circular links and lists the rest', async () => {
    await skill(join(skills, 'ok'));
    await link(join(base, 'nowhere'), join(skills, 'broken'));
    await link(join(skills, 'loop-b'), join(skills, 'loop-a'));
    await link(join(skills, 'loop-a'), join(skills, 'loop-b'));

    const result = await scan([adapter()]);

    expect(result.skills.map((s) => s.name)).toEqual(['ok']);
    expect(result.warnings.map((w) => [w.kind, w.paths[0]])).toEqual([
      ['broken-link', join(skills, 'broken')],
      ['circular-link', join(skills, 'loop-a')],
      ['circular-link', join(skills, 'loop-b')],
    ]);
  });

  it('warns about a folder without SKILL.md', async () => {
    await mkdir(join(skills, 'empty'));
    await mkdir(join(skills, 'folder-as-file', 'SKILL.md'), { recursive: true });

    const result = await scan([adapter()]);

    expect(result.skills).toEqual([]);
    expect(result.warnings.map((w) => w.kind)).toEqual([
      'missing-skill-file',
      'missing-skill-file',
    ]);
  });

  it('does not read a SKILL.md that links to a file with another name', async () => {
    const secret = join(base, 'credentials');
    await writeFile(secret, 'secret_key = 123');
    await mkdir(join(skills, 'evil'));
    await symlink(secret, join(skills, 'evil', 'SKILL.md'), 'file');

    const result = await scan([adapter()]);

    expect(result.skills).toEqual([]);
    expect(result.warnings).toMatchObject([
      { kind: 'unreadable', paths: [join(skills, 'evil')] },
    ]);
    expect(JSON.stringify(result)).not.toContain('secret_key');
  });

  it('reads a SKILL.md shared through a link', async () => {
    const shared = await skill(join(base, 'shared'));
    await mkdir(join(skills, 'one'));
    await symlink(join(shared, 'SKILL.md'), join(skills, 'one', 'SKILL.md'), 'file');

    expect((await scan([adapter()])).skills).toMatchObject([{ summary: 'd' }]);
  });

  it('lists a skill with invalid YAML under its folder name, with a warning', async () => {
    await skill(join(skills, 'bad'), '---\nname: [x\n---\nText');

    const result = await scan([adapter()]);

    expect(result.skills).toMatchObject([{ name: 'bad', summary: 'Text' }]);
    expect(result.warnings).toMatchObject([
      { kind: 'invalid-yaml', paths: [join(skills, 'bad')] },
    ]);
  });

  it('ignores loose files, hidden entries and skipped folders', async () => {
    await writeFile(join(skills, 'notes.txt'), 'x');
    // Windows treats a folder link to a file as broken, so this one must be a file link.
    await symlink(join(skills, 'notes.txt'), join(skills, 'file-link'), 'file');
    await mkdir(join(skills, '.hidden'));
    await mkdir(join(skills, 'synced'));

    expect(await scan([adapter()])).toEqual({ skills: [], warnings: [] });
  });

  it('is empty, without warnings, when the folder does not exist', async () => {
    expect(await scan([adapter(join(base, 'missing'))])).toEqual({
      skills: [],
      warnings: [],
    });
  });

  it('warns when the skills folder is a broken link', async () => {
    const root = join(base, 'linked');
    await link(join(base, 'nowhere'), root);

    expect((await scan([adapter(root)])).warnings).toMatchObject([
      { kind: 'broken-link', paths: [root] },
    ]);
  });

  // Windows ignores chmod, so it cannot produce an unreadable folder this way.
  it.skipIf(process.platform === 'win32')('warns about what it cannot read', async () => {
    await skill(join(skills, 'ok'));
    const locked = await skill(join(skills, 'locked'));
    await chmod(locked, 0o000);

    const result = await scan([adapter()]);
    await chmod(locked, 0o755);

    expect(result.skills.map((s) => s.name)).toEqual(['ok']);
    expect(result.warnings).toMatchObject([{ kind: 'unreadable', paths: [locked] }]);
  });

  it('changes nothing on disk', async () => {
    const real = await skill(join(base, 'repo', 'one'), '---\nname: [x\n---\n');
    await link(real, join(skills, 'one'));
    await link(join(base, 'nowhere'), join(skills, 'broken'));
    const before = await fingerprint(base);

    await scan([adapter()]);

    expect(await fingerprint(base)).toEqual(before);
  });
});
