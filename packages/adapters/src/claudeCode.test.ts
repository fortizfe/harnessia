import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claudeCode } from './claudeCode';

let base: string;
let config: string;
let code: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-claude-')));
  config = join(base, 'home', '.claude');
  code = join(base, 'home', 'code');
  await mkdir(code, { recursive: true });
  vi.stubEnv('CLAUDE_CONFIG_DIR', config);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(base, { recursive: true, force: true });
});

async function write(path: string, content: unknown = 'x') {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, typeof content === 'string' ? content : JSON.stringify(content));
}

const locate = (...folders: string[]) => claudeCode.locate(folders);
const rootsOf = async (scope: string, ...folders: string[]) =>
  (await locate(...folders)).roots.filter((root) => root.scope === scope);

/** Installs a plugin the way Claude Code does, and gives its folder. */
async function install(id: string, entry: object = {}, manifest: object = {}) {
  const folder = join(config, 'plugins', 'cache', id);
  await write(join(folder, '.claude-plugin', 'plugin.json'), manifest);
  installed[id] = [
    ...(installed[id] ?? []),
    { scope: 'user', installPath: folder, version: '1.0', ...entry },
  ];
  await write(join(config, 'plugins', 'installed_plugins.json'), { plugins: installed });
  return folder;
}
let installed: Record<string, object[]> = {};
beforeEach(() => {
  installed = {};
});

describe('personal skills', () => {
  it('come from CLAUDE_CONFIG_DIR, leaving synced ones out', async () => {
    expect(await rootsOf('personal')).toEqual([
      { path: join(config, 'skills'), scope: 'personal', skip: ['synced'] },
    ]);
  });

  it.each([undefined, ''])('come from ~/.claude when it is %j', async (value) => {
    vi.stubEnv('CLAUDE_CONFIG_DIR', value);

    const [root] = await rootsOf('personal');

    expect(root?.path).toBe(join(homedir(), '.claude', 'skills'));
  });
});

describe('project skills', () => {
  it('are found at any depth, also in nested projects', async () => {
    await mkdir(join(code, 'app', '.claude', 'skills'), { recursive: true });
    await mkdir(join(code, 'app', 'a', 'b', 'inner', '.claude', 'skills'), {
      recursive: true,
    });
    await mkdir(join(code, 'other', '.claude'), { recursive: true });

    expect(await rootsOf('project', code, join(code, 'app'))).toEqual([
      {
        path: join(code, 'app', '.claude', 'skills'),
        scope: 'project',
        project: join(code, 'app'),
      },
      {
        path: join(code, 'app', 'a', 'b', 'inner', '.claude', 'skills'),
        scope: 'project',
        project: join(code, 'app', 'a', 'b', 'inner'),
      },
    ]);
  });

  it('are not looked for in dependencies, builds, links or the own configuration', async () => {
    for (const folder of ['node_modules', '.git', 'dist', 'build', '.venv']) {
      await mkdir(join(code, folder, 'x', '.claude', 'skills'), { recursive: true });
    }
    await mkdir(join(base, 'elsewhere', '.claude', 'skills'), { recursive: true });
    await symlink(join(base, 'elsewhere'), join(code, 'linked'), 'junction');
    await symlink(code, join(code, 'loop'), 'junction');
    await mkdir(join(config, 'skills'), { recursive: true });
    await mkdir(join(config, 'plugins', 'x', '.claude', 'skills'), { recursive: true });

    expect(await rootsOf('project', join(base, 'home'))).toEqual([]);
  });

  it('are looked for in the data of other applications only when asked', async () => {
    const home = join(base, 'home');
    vi.stubEnv('HOME', home);
    vi.stubEnv('USERPROFILE', home);
    const library = join(home, 'Library');
    await mkdir(join(library, 'app', '.claude', 'skills'), { recursive: true });

    expect(await rootsOf('project', home)).toEqual([]);
    expect(await rootsOf('project', library)).toHaveLength(1);
  });

  it('are found through a linked skills folder', async () => {
    await mkdir(join(code, 'app', '.agents', 'skills'), { recursive: true });
    await mkdir(join(code, 'app', '.claude'));
    const path = join(code, 'app', '.claude', 'skills');
    await symlink(join(code, 'app', '.agents', 'skills'), path, 'junction');

    expect(await rootsOf('project', code)).toMatchObject([{ path }]);
  });
});

describe('unreadable folders', () => {
  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'give one warning and do not stop the search',
    async () => {
      const closed = ['a', 'b', 'c', 'd'].map((name) => join(code, name));
      for (const folder of closed) await mkdir(folder, { mode: 0o000 });
      await mkdir(join(code, 'app', '.claude', 'skills'), { recursive: true });

      const { roots, warnings } = await locate(code);

      expect(roots).toContainEqual(
        expect.objectContaining({ project: join(code, 'app') }),
      );
      expect(warnings).toEqual([
        {
          kind: 'unreadable',
          paths: closed.slice(0, 3),
          message: expect.stringContaining('4'),
        },
      ]);
    },
  );
});

describe('plugin skills', () => {
  const plugins = () => rootsOf('plugin');

  it('come only from installed plugins, with version and project', async () => {
    const user = await install('one@market');
    const project = await install('two@market', {
      scope: 'project',
      projectPath: code,
      version: 'unknown',
    });
    for (const folder of [
      user,
      project,
      join(config, 'plugins', 'cache', 'old@market'),
    ]) {
      await write(join(folder, 'skills', 'a', 'SKILL.md'));
      await write(join(folder, '.claude', 'skills', 'internal', 'SKILL.md'));
    }

    const file = join(config, 'plugins', 'installed_plugins.json');
    expect(await plugins()).toEqual([
      {
        path: join(user, 'skills'),
        scope: 'plugin',
        plugin: { name: 'one@market', version: '1.0', scope: 'user', file },
      },
      {
        path: join(project, 'skills'),
        scope: 'plugin',
        project: code,
        plugin: { name: 'two@market', version: undefined, scope: 'project', file },
      },
    ]);
  });

  it('also come from the folders the plugin declares, but never from outside it', async () => {
    const skills = ['./extra', './single', './skills/a', '../../../secret', '/', 3];
    const folder = await install('one@market', {}, { skills });
    await write(join(folder, 'skills', 'a', 'SKILL.md'));
    await write(join(folder, 'extra', 'b', 'SKILL.md'));
    await write(join(folder, 'single', 'SKILL.md'));
    await write(join(config, 'secret', 'c', 'SKILL.md'));

    expect(await plugins()).toMatchObject([
      { path: join(folder, 'skills') },
      { path: join(folder, 'extra') },
      { path: join(folder, 'single'), isSkill: true },
    ]);
  });

  it('may be the plugin itself', async () => {
    const folder = await install('one@market');
    await write(join(folder, 'SKILL.md'));

    expect(await plugins()).toMatchObject([{ path: folder, isSkill: true }]);
  });

  it('follow what the marketplace declares', async () => {
    const market = join(config, 'plugins', 'marketplaces', 'market');
    await write(join(config, 'plugins', 'known_marketplaces.json'), {
      market: { installLocation: market },
    });
    await write(join(market, '.claude-plugin', 'marketplace.json'), {
      plugins: [
        { name: 'only', source: './', skills: ['./skills/a'] },
        { name: 'more', source: { source: 'github' }, skills: './extra' },
      ],
    });
    const only = await install('only@market');
    const more = await install('more@market');
    for (const folder of [only, more]) {
      await write(join(folder, 'skills', 'a', 'SKILL.md'));
      await write(join(folder, 'skills', 'b', 'SKILL.md'));
      await write(join(folder, 'extra', 'c', 'SKILL.md'));
    }

    expect(await plugins()).toMatchObject([
      { path: join(only, 'skills', 'a'), isSkill: true },
      { path: join(more, 'skills') },
      { path: join(more, 'extra') },
    ]);
  });

  it('give a warning when the list of plugins is damaged', async () => {
    const file = join(config, 'plugins', 'installed_plugins.json');
    await write(file, '{broken');
    expect((await locate()).warnings).toMatchObject([
      { kind: 'unreadable', paths: [file] },
    ]);

    for (const strange of ['null', '{"plugins":{"a":null,"b":[{"installPath":3}]}}']) {
      await write(file, strange);
      expect(await plugins()).toEqual([]);
    }
  });
});

describe('synced skills', () => {
  it('are listed for each account', async () => {
    await write(join(config, 'skills', 'synced', 'account', 'pdf', 'SKILL.md'));
    await write(join(config, 'skills', 'synced', '.bucket-account'));

    expect(await rootsOf('synced')).toEqual([
      { path: join(config, 'skills', 'synced', 'account'), scope: 'synced' },
    ]);
  });

  it('include those of synced plugins, in their last generation', async () => {
    const account = join(config, 'plugins', 'synced', 'account');
    for (const [folder, version] of [
      ['tools~g2', '2'],
      ['tools~g10', '10'],
    ]) {
      const manifest = { name: 'tools', version };
      await write(join(account, `${folder}`, '.claude-plugin', 'plugin.json'), manifest);
      await write(join(account, `${folder}`, 'skills', 'a', 'SKILL.md'));
      await write(join(account, `${folder}.meta.json`), { marketplace_name: 'work' });
    }
    await write(join(account, 'unrelated', 'file'));

    expect(await rootsOf('synced')).toEqual([
      {
        path: join(account, 'tools~g10', 'skills'),
        scope: 'synced',
        plugin: {
          name: 'tools@work',
          version: '10',
          file: join(account, 'tools~g10.meta.json'),
        },
      },
    ]);
  });
});

describe('repositories', () => {
  it('are found in the search folders, also as a .git file and one inside another', async () => {
    await mkdir(join(code, 'app', '.git'), { recursive: true });
    await write(join(code, 'app', 'sub', '.git'), 'gitdir: ../.git/modules/sub');
    await mkdir(join(code, 'group', 'lib', '.git'), { recursive: true });
    await mkdir(join(code, 'node_modules', 'dep', '.git'), { recursive: true });
    await mkdir(join(code, 'plain'), { recursive: true });
    await symlink(join(code, 'app'), join(code, 'linked'), 'junction');

    expect((await locate(code)).repositories).toEqual([
      join(code, 'app'),
      join(code, 'app', 'sub'),
      join(code, 'group', 'lib'),
    ]);
  });
});
