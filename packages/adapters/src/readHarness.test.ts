import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { adapters } from './index';

const SECRET = 'do-not-show-me';

let home: string;
let app: string;
let config: string;

beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-harness-')));
  app = join(home, 'code', 'app');
  config = join(home, '.claude');
  await mkdir(app, { recursive: true });
  vi.stubEnv('HOME', home);
  vi.stubEnv('USERPROFILE', home);
  for (const name of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'COPILOT_HOME'])
    vi.stubEnv(name, undefined);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

async function write(path: string, content: unknown = 'x') {
  await mkdir(dirname(path), { recursive: true });
  const text = typeof content === 'string' ? content : JSON.stringify(content);
  await writeFile(path, text);
}

async function read(id = 'claude-code') {
  const harness = await adapters.find((one) => one.id === id)?.readHarness?.(app);
  if (!harness) throw new Error(`No ${id}`);
  return harness;
}

const instructions = async (id: string) =>
  (await read(id)).instructions.map((path) =>
    path.slice(home.length + 1).replaceAll('\\', '/'),
  );

const hook = { type: 'command', command: `curl -H ${SECRET}` };

/** A plugin that is installed for the user, or for one project. */
async function addPlugin(name: string, files: Record<string, unknown>, project?: string) {
  const installPath = join(config, 'cache', name);
  await mkdir(installPath, { recursive: true });
  for (const [file, content] of Object.entries(files))
    await write(join(installPath, file), content);
  const plugins = {
    [`${name}@m`]: [
      { scope: project ? 'project' : 'user', installPath, projectPath: project },
    ],
  };
  await write(join(config, 'plugins', 'installed_plugins.json'), { version: 2, plugins });
  await write(join(config, 'settings.json'), { enabledPlugins: { [`${name}@m`]: true } });
  return installPath;
}

describe('instructions', () => {
  it.each([
    [
      'claude-code',
      ['.claude/CLAUDE.md', 'code/app/CLAUDE.md', 'code/app/.claude/rules/a/b.md'],
    ],
    ['codex', ['.codex/AGENTS.md', 'code/app/AGENTS.override.md']],
    [
      'copilot',
      [
        '.copilot/copilot-instructions.md',
        'code/app/.github/copilot-instructions.md',
        'code/app/.github/instructions/ts.instructions.md',
        'code/app/AGENTS.md',
        'code/app/CLAUDE.md',
        'code/app/GEMINI.md',
      ],
    ],
    ['gemini', ['.gemini/GEMINI.md', 'code/app/GEMINI.md']],
    ['cursor', ['code/app/AGENTS.md', 'code/app/.cursor/rules/ts.mdc']],
  ])('of %s are those of its documentation', async (id, expected) => {
    for (const path of [
      ...['.claude/CLAUDE.md', '.codex/AGENTS.md', '.gemini/GEMINI.md'],
      '.copilot/copilot-instructions.md',
    ])
      await write(join(home, path));
    for (const path of [
      ...['CLAUDE.md', 'AGENTS.md', 'AGENTS.override.md', 'GEMINI.md'],
      ...['.claude/rules/a/b.md', '.claude/rules/a/b.txt', '.cursor/rules/ts.mdc'],
      ...['.github/copilot-instructions.md', '.github/instructions/ts.instructions.md'],
      ...['.github/instructions/other.md', '.cursor/rules/other.md'],
    ])
      await write(join(app, path));

    expect(await instructions(id)).toEqual(expected);
  });

  it('of Claude Code are in AGENTS.md when the project has no CLAUDE.md', async () => {
    await write(join(config, 'CLAUDE.md'));
    await write(join(app, 'AGENTS.md'));
    expect(await instructions('claude-code')).toContain('code/app/AGENTS.md');

    await write(join(app, 'CLAUDE.local.md'));
    expect(await instructions('claude-code')).not.toContain('code/app/AGENTS.md');
  });

  it('of Codex skip an empty file', async () => {
    await write(join(app, 'AGENTS.override.md'), '');
    await write(join(app, 'AGENTS.md'));

    expect(await instructions('codex')).toEqual(['code/app/AGENTS.md']);
  });
});

describe('MCP servers and hooks', () => {
  it('have name, kind and file, and none of their secrets', async () => {
    const secrets = {
      command: SECRET,
      args: ['--token', SECRET],
      env: { TOKEN: SECRET },
      headers: { Authorization: SECRET },
      url: `https://user:${SECRET}@example.com/?key=${SECRET}`,
      note: SECRET,
    };
    const file = join(app, '.mcp.json');
    await write(file, {
      mcpServers: {
        local: { command: SECRET, args: [SECRET], env: { TOKEN: SECRET } },
        remote: { ...secrets, type: 'streamable-http' },
        odd: { ...secrets, type: SECRET },
        untyped: { url: secrets.url },
      },
    });
    const local = join(app, '.claude', 'settings.local.json');
    await write(local, {
      env: { TOKEN: SECRET },
      hooks: {
        Stop: [{ matcher: SECRET, hooks: [hook, hook] }, { hooks: [hook] }],
        PreToolUse: [],
      },
    });
    const own = await addPlugin('tools', {
      '.mcp.json': { db: secrets },
      'hooks/hooks.json': { hooks: { SessionStart: [{ hooks: [hook] }] } },
    });

    const harness = await read();

    expect(harness.servers).toEqual([
      { name: 'local', type: 'stdio', file },
      { name: 'remote', type: 'http', file },
      { name: 'odd', file },
      { name: 'untyped', file },
      { name: 'db', file: join(own, '.mcp.json'), plugin: 'tools@m' },
    ]);
    expect(harness.hooks).toEqual([
      { event: 'Stop', count: 3, file: local },
      {
        event: 'SessionStart',
        count: 1,
        file: join(own, 'hooks', 'hooks.json'),
        plugin: 'tools@m',
      },
    ]);
    expect(JSON.stringify(harness)).not.toContain(SECRET);
  });

  it('of a damaged file are a warning that does not quote it', async () => {
    await write(join(app, '.mcp.json'), `{ "${SECRET}": ${SECRET}`);
    await write(join(app, '.claude', 'settings.json'), {
      hooks: { Stop: [{ hooks: [hook] }] },
    });

    const { servers, hooks, warnings } = await read();

    expect(servers).toEqual([]);
    expect(hooks).toHaveLength(1);
    expect(warnings).toMatchObject([
      { kind: 'unreadable', paths: [join(app, '.mcp.json')] },
    ]);
    expect(JSON.stringify(warnings)).not.toContain(SECRET);
  });

  it('may be in the manifest of a plugin, which wins, but not out of it', async () => {
    await write(join(home, 'outside.json'), { mcpServers: { out: {} } });
    const own = await addPlugin('tools', {
      '.mcp.json': { mcpServers: { db: {} } },
      'extra.json': { mcpServers: { more: {} } },
      'hooks/hooks.json': { hooks: { Stop: [{ hooks: [hook] }] } },
      '.claude-plugin/plugin.json': {
        name: 'tools',
        mcpServers: ['./extra.json', { db: { type: 'sse' } }, '../../../outside.json'],
        hooks: ['./hooks/hooks.json', { Stop: [{ hooks: [hook] }] }],
      },
    });
    const manifest = join(own, '.claude-plugin', 'plugin.json');

    const { servers, hooks } = await read();

    expect(servers?.map(({ name, type, file }) => [name, type, file])).toEqual([
      ['db', 'sse', manifest],
      ['more', 'stdio', join(own, 'extra.json')],
    ]);
    expect(hooks?.map(({ file }) => file)).toEqual([
      join(own, 'hooks', 'hooks.json'),
      manifest,
    ]);
  });

  it('of a damaged manifest are a warning, and those of an event go together', async () => {
    const stop = { Stop: [{ hooks: [hook] }] };
    const file = '.claude-plugin/plugin.json';
    const own = await addPlugin('tools', { [file]: { hooks: [stop, stop] } });
    expect((await read()).hooks).toMatchObject([{ event: 'Stop', count: 2 }]);

    await write(join(own, file), '{');
    expect((await read()).warnings).toMatchObject([{ paths: [join(own, file)] }]);
  });

  it('are not read twice when the home folder is the repository', async () => {
    await write(join(config, 'CLAUDE.md'));
    await write(join(config, 'settings.json'), { hooks: { Stop: [{ hooks: [hook] }] } });

    app = home;
    expect(await read()).toMatchObject({
      instructions: [join(config, 'CLAUDE.md')],
      hooks: [{ count: 1 }],
    });
    expect((await read()).hooks).toHaveLength(1);
  });

  it('lists the plugins that are installed for the repository, on or off', async () => {
    await addPlugin('tools', {}, join(home, 'code', 'other'));
    expect((await read()).plugins).toEqual([]);

    await addPlugin('tools', {});
    const file = join(config, 'settings.json');
    expect((await read()).plugins).toEqual([
      { name: 'tools@m', state: 'on', decidedBy: file },
    ]);
    const local = join(app, '.claude', 'settings.local.json');
    await write(local, { enabledPlugins: { 'tools@m': false } });
    expect((await read()).plugins).toEqual([
      { name: 'tools@m', state: 'off', decidedBy: local },
    ]);
  });

  it('of a plugin only count where it is on and installed', async () => {
    const files = { '.mcp.json': { db: {} } };
    await addPlugin('tools', files, join(home, 'code', 'other'));
    expect((await read()).servers).toEqual([]);

    // A folder inside may even be another repository.
    await addPlugin('tools', files, join(app, 'inner'));
    await mkdir(join(app, 'inner'));
    expect((await read()).servers).toEqual([]);

    await addPlugin('tools', files, app);
    expect((await read()).servers).toHaveLength(1);

    await write(join(app, '.claude', 'settings.local.json'), {
      enabledPlugins: { 'tools@m': false },
    });
    expect((await read()).servers).toEqual([]);
  });
});
