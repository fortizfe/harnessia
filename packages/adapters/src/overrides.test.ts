import { execFileSync } from 'node:child_process';
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { overrides } from './overrides';

let base: string;
let repository: string;
let file: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-overrides-')));
  repository = join(base, 'app');
  file = join(repository, '.claude', 'settings.local.json');
  await mkdir(join(repository, '.claude'), { recursive: true });
});
afterEach(() => {
  vi.unstubAllEnvs();
  return rm(base, { recursive: true, force: true });
});

/** Reviews and confirms, as the panel does. */
async function set(name: string, value: string | null) {
  const before = await overrides.read(repository, name);
  if ('problem' in before) throw new Error(before.problem);
  const after = await overrides.write(repository, name, value, before.seen);
  if ('problem' in after) throw new Error(after.problem);
  return { before, after };
}

it('changes only the entry of the skill, and undoes it', async () => {
  const text = `{
    "env": { "TOKEN": "secret" },
    "skillOverrides": { "one": "name-only", "two": "off" },
    "unknown": [1, 2.5, null]
}`;
  await writeFile(file, text);
  if (process.platform !== 'win32') await chmod(file, 0o640);

  const { before, after } = await set('one', 'off');

  expect(before).toEqual({ file, value: 'name-only', seen: expect.any(String) });
  expect(after).toMatchObject({ file, value: 'off' });
  const expected = JSON.parse(text);
  expected.skillOverrides.one = 'off';
  const written = await readFile(file, 'utf8');
  expect(written).toBe(`${JSON.stringify(expected, null, 4)}\n`);
  if (process.platform !== 'win32') expect((await stat(file)).mode & 0o777).toBe(0o640);
  expect(await readdir(join(repository, '.claude'))).toEqual(['settings.local.json']);

  await overrides.write(repository, 'one', 'name-only', after.seen);
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(JSON.parse(text));
});

it('creates the file and its folder, and undoing removes the entry', async () => {
  await rm(join(repository, '.claude'), { recursive: true });

  const { before, after } = await set('one', 'off');

  expect(before.value).toBeUndefined();
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({
    skillOverrides: { one: 'off' },
  });
  await overrides.write(repository, 'one', null, after.seen);
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({});
});

it('takes any name as a name', async () => {
  await set('__proto__', 'off');
  await set('constructor', 'off');

  expect(await readFile(file, 'utf8')).toContain('"__proto__": "off"');
  expect((await set('constructor', null)).before.value).toBe('off');
  expect(await readFile(file, 'utf8')).toContain('"__proto__": "off"');
});

it.each(['', '[]', '{ "TOKEN": "secret", }', '{ "skillOverrides": [] }'])(
  'does not touch a damaged file: %s',
  async (text) => {
    await writeFile(file, text);

    const answers = [
      await overrides.read(repository, 'one'),
      await overrides.write(repository, 'one', 'off', 'any'),
    ];

    for (const answer of answers) {
      expect(answer).toEqual({ problem: expect.stringContaining('is not valid') });
      expect(JSON.stringify(answer)).not.toContain('secret');
    }
    expect(await readFile(file, 'utf8')).toBe(text);
  },
);

it('does not write over a change that was not reviewed', async () => {
  const reviewed = await overrides.read(repository, 'one');
  if ('problem' in reviewed) throw new Error(reviewed.problem);
  await writeFile(file, '{ "model": "x" }');

  const answer = await overrides.write(repository, 'one', 'off', reviewed.seen);

  expect(answer).toEqual({ problem: expect.stringContaining('has changed') });
  expect(await readFile(file, 'utf8')).toBe('{ "model": "x" }');
});

it('writes nothing but a state', async () => {
  const { seen } = (await overrides.read(repository, 'one')) as { seen: string };

  for (const value of ['nope', { a: 1 }, undefined])
    expect(await overrides.write(repository, 'one', value, seen)).toHaveProperty(
      'problem',
    );
  expect(await readdir(join(repository, '.claude'))).toEqual([]);
});

it('does not follow a link out of the repository', async () => {
  const outside = join(base, 'outside');
  await mkdir(outside);
  await writeFile(join(outside, 'settings.local.json'), '{}');
  await rm(join(repository, '.claude'), { recursive: true });
  await symlink(outside, join(repository, '.claude'), 'junction');

  const problem = expect.stringContaining('leads out of the repository');
  expect(await overrides.read(repository, 'one')).toEqual({ problem });
  expect(await overrides.write(repository, 'one', 'off', '')).toEqual({ problem });
  expect(await readFile(join(outside, 'settings.local.json'), 'utf8')).toBe('{}');
});

// Making a link to a file needs permission on Windows.
it.skipIf(process.platform === 'win32')('keeps a link to a file inside', async () => {
  const target = join(repository, 'mine.json');
  await writeFile(target, '{}');
  await symlink(target, file);

  expect((await set('one', 'off')).before.file).toBe(target);
  expect(JSON.parse(await readFile(file, 'utf8')).skillOverrides).toEqual({ one: 'off' });

  await rm(target);
  expect(await overrides.read(repository, 'one')).toHaveProperty('problem');
});

it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
  'gives the reason when it cannot write',
  async () => {
    const { seen } = (await overrides.read(repository, 'one')) as { seen: string };
    await chmod(join(repository, '.claude'), 0o500);

    const answer = await overrides.write(repository, 'one', 'off', seen);

    await chmod(join(repository, '.claude'), 0o700);
    expect(answer).toEqual({ problem: expect.stringContaining('(EACCES)') });
  },
);

it.skipIf(process.getuid?.() === 0)('does not replace a read-only file', async () => {
  await writeFile(file, '{}');
  const { seen } = (await overrides.read(repository, 'one')) as { seen: string };
  await chmod(file, 0o444);

  const answer = await overrides.write(repository, 'one', 'off', seen);

  await chmod(file, 0o644);
  expect(answer).toEqual({ problem: expect.stringContaining('cannot be written') });
  expect(await readFile(file, 'utf8')).toBe('{}');
});

it('gives the line to ignore, unless git already does', async () => {
  // The user of this machine may ignore it everywhere.
  for (const name of ['HOME', 'USERPROFILE', 'XDG_CONFIG_HOME']) vi.stubEnv(name, base);
  execFileSync('git', ['init', '-q', repository]);
  const line = '.claude/settings.local.json';

  expect(await overrides.read(repository, 'one')).toMatchObject({ toIgnore: line });
  await writeFile(join(repository, '.gitignore'), `${line}\n`);
  expect(await overrides.read(repository, 'one')).not.toHaveProperty('toIgnore');
});
