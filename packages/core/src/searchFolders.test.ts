import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSearchFolders } from './searchFolders';
import { createSettings } from './settings';

let base: string;
let home: string;
let code: string;
let file: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-folders-')));
  home = join(base, 'home');
  code = join(home, 'code');
  file = join(home, '.config', 'harnessia', 'config.json');
  await mkdir(code, { recursive: true });
  await mkdir(join(home, 'dev'));
  await mkdir(join(home, 'docs'));
  await mkdir(join(base, 'outside'));
});

afterEach(() => rm(base, { recursive: true, force: true }));

const open = (current = join(home, 'docs')) =>
  createSearchFolders({ home, current, settings: createSettings(file) });
const paths = async (folders = open()) =>
  (await folders.list()).folders.map((f) => f.path);
const docs = () => join(home, 'docs');
const saved = async () => JSON.parse(await readFile(file, 'utf8'));

async function writeConfig(text: string) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, text);
}

describe('search folders', () => {
  it('start with the usual ones that exist and the current one, writing nothing', async () => {
    expect(await open().list()).toEqual({
      folders: [
        { path: code },
        { path: join(home, 'dev') },
        { path: docs(), current: true },
      ],
      warnings: [],
    });
    expect(await readdir(home)).not.toContain('.config');
  });

  it('include the current folder once', async () => {
    expect((await open(code).list()).folders).toEqual([
      { path: code },
      { path: join(home, 'dev') },
    ]);
  });

  it('never go above the home folder', async () => {
    expect((await open(base).list()).folders).toContainEqual({
      path: home,
      current: true,
    });
  });

  it('keep what is added and removed', async () => {
    await mkdir(join(home, 'work'));

    expect(await open().add('~/work')).toBeUndefined();
    expect(await open().add(` ${docs()}${sep} `)).toBeUndefined();
    await open().remove(code);

    expect(await saved()).toEqual({
      folders: [join(home, 'dev'), join(home, 'work'), docs()],
    });
    expect(await paths()).toEqual([join(home, 'dev'), join(home, 'work'), docs()]);
    expect(await readdir(dirname(file))).toEqual(['config.json']);
  });

  it('can be none', async () => {
    await open().remove(code);
    await open().remove(join(home, 'dev'));

    expect(await paths()).toEqual([docs()]);
  });

  it('are not lost when two are added at once', async () => {
    const folders = open();
    await Promise.all([folders.add('~/docs'), folders.add('~')]);

    expect(await paths(folders)).toEqual([code, join(home, 'dev'), docs(), home]);
  });

  it.each([
    ['work', 'full path'],
    ['', 'full path'],
    ['~/missing', 'does not exist'],
    ['~/file', 'not a folder'],
    ['~/..', 'outside your home'],
    ['~/../outside', 'outside your home'],
    ['~/link', 'outside your home'],
    ['~/code', 'already'],
    ['~/co\0de', 'cannot be read'],
  ])('refuse %j', async (path, reason) => {
    await writeFile(join(home, 'file'), '');
    await symlink(join(base, 'outside'), join(home, 'link'), 'junction');

    expect(await open().add(path)).toContain(reason);
    expect(await readdir(home)).not.toContain('.config');
  });

  it.runIf(process.platform === 'win32')(
    'refuse a network path without opening it',
    async () => {
      expect(await open().add('\\\\server.invalid\\share')).toContain(
        'outside your home',
      );
    },
  );

  it('are the real ones, once each, however the file is written', async () => {
    await symlink(code, join(home, 'alias'), 'junction');
    const dev = `${join(home, 'dev')}${sep}`;
    await writeConfig(JSON.stringify({ folders: ['~/code', join(home, 'alias'), dev] }));

    expect(await open(code).list()).toEqual({
      folders: [{ path: code }, { path: join(home, 'dev') }],
      warnings: [],
    });
    expect(await open().add('~/code')).toContain('already');
    await open().remove(code);
    expect(await saved()).toEqual({ folders: [join(home, 'dev')] });
  });

  it('that no longer exist can be removed', async () => {
    const gone = join(home, 'gone');
    await writeConfig(JSON.stringify({ folders: [gone, code] }));

    await open().remove(gone);

    expect(await saved()).toEqual({ folders: [code] });
  });

  it('that disappear or move out of the home stay in the list with a warning', async () => {
    await symlink(join(base, 'outside'), join(home, 'link'), 'junction');
    const gone = join(home, 'gone');
    await writeConfig(JSON.stringify({ folders: [gone, join(home, 'link'), code] }));

    const { folders, warnings } = await open().list();

    expect(folders).toMatchObject([
      { path: gone, problem: expect.stringContaining('does not exist') },
      { path: join(home, 'link'), problem: expect.stringContaining('outside') },
      { path: code },
      { path: docs() },
    ]);
    expect(warnings).toMatchObject([
      { kind: 'search-folder', paths: [gone] },
      { kind: 'search-folder', paths: [join(home, 'link')] },
    ]);
  });

  it.each(['{broken', '[]', '{"folders":"x"}', '{"folders":[1]}'])(
    'fall back to the usual ones when the configuration is %s, until saving',
    async (text) => {
      await writeConfig(text);

      expect(await paths()).toEqual([code, join(home, 'dev'), docs()]);
      expect((await open().list()).warnings).toMatchObject([
        { kind: 'invalid-config', paths: [file] },
      ]);
      expect(await readFile(file, 'utf8')).toBe(text);

      await open().remove(code);
      expect(await saved()).toEqual({ folders: [join(home, 'dev')] });
    },
  );
});
