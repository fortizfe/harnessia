import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import type { LoadedSkill, Repository, Skill } from '@harnessia/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { starter } from './starter';

let base: string;
let config: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-starter-')));
  config = join(base, 'config');
  vi.stubEnv('CLAUDE_CONFIG_DIR', config);
  await mkdir(join(base, 'app'));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(base, { recursive: true, force: true });
});

async function write(path: string, content: unknown) {
  const file = join(base, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, typeof content === 'string' ? content : JSON.stringify(content));
  return file;
}

const repository = (id: string, more: Partial<Repository> = {}): Repository => ({
  id,
  name: id,
  path: join(base, id),
  skills: [],
  loaded: [],
  harness: { isStarted: false, plugins: [], instructions: [], servers: [], hooks: [] },
  ...more,
});
const loaded = (skill: string, more: Partial<LoadedSkill> = {}): LoadedSkill => ({
  skill,
  agent: 'claude-code',
  scope: 'personal',
  state: 'on',
  ...more,
});
const declared = (id: string, folder?: string) =>
  ({
    id,
    name: id,
    realPath: join(base, id),
    origin: {
      kind: 'declared',
      name: 'you/skills',
      file: '',
      url: 'https://github.com/you/skills.git',
      folder,
    },
  }) as unknown as Skill;

describe('list', () => {
  it('says what can be taken, and why the rest cannot', async () => {
    const source = repository('model', {
      loaded: [
        loaded('known'),
        loaded('there'),
        loaded('unknown'),
        loaded('off', { state: 'off' }),
        loaded('plugged', { scope: 'plugin' }),
      ],
      harness: {
        ...repository('x').harness,
        plugins: [
          { name: 'inside@market', state: 'on' },
          { name: 'lost@nowhere', state: 'on' },
          { name: 'idle@market', state: 'off' },
        ],
      },
    });
    const target = repository('app', { loaded: [loaded('there', { scope: 'project' })] });
    const market = await write('market/.claude-plugin/marketplace.json', {
      plugins: [{ name: 'inside', source: './plugins/inside/' }],
    });
    await write('config/plugins/known_marketplaces.json', {
      market: {
        source: { source: 'github', repo: 'you/market' },
        installLocation: dirname(dirname(market)),
      },
    });
    const entry = { scope: 'user', gitCommitSha: 'abc', installPath: base };
    await write('config/plugins/installed_plugins.json', {
      plugins: { 'inside@market': [entry] },
    });
    await write('model/.mcp.json', {
      mcpServers: {
        docs: { command: 'docs', env: { DOCS_KEY: 'do-not-show' } },
        risky: { command: 'x', args: ['--token=do-not-show'] },
      },
    });
    const skills = ['known', 'there', 'off', 'plugged'].map((id) => declared(id, id));

    const parts = await starter.list(
      source,
      target,
      [...skills, declared('unknown')],
      false,
    );

    const reason = expect.any(String);
    expect(parts).toEqual([
      {
        id: 'skill known',
        kind: 'skill',
        name: 'known',
        note: expect.stringContaining('last version'),
      },
      { id: 'skill there', kind: 'skill', name: 'there', reason },
      { id: 'skill unknown', kind: 'skill', name: 'unknown', reason },
      { id: 'plugin inside@market', kind: 'plugin', name: 'inside@market' },
      { id: 'plugin lost@nowhere', kind: 'plugin', name: 'lost@nowhere', reason },
      {
        id: 'server docs',
        kind: 'server',
        name: 'docs',
        note: 'Its values are not copied. Set DOCS_KEY.',
      },
      { id: 'server risky', kind: 'server', name: 'risky', reason },
    ]);
    expect(JSON.stringify(parts)).not.toContain('do-not-show');
  });
});

describe.skipIf(process.platform === 'win32')('with an APM that is a script', () => {
  const source = () => repository('model', { loaded: [loaded('known')] });
  const target = () => repository('app');
  const chosen = {
    parts: ['skill known', 'server docs'],
    agents: ['claude-code', 'codex'],
  };
  const skills = () => [declared('known', 'skills/known')];

  beforeEach(async () => {
    const file = await write(
      'bin/apm',
      `#!/bin/sh
echo "$*" >> "${base}/calls"
[ ! -f "$APM_HOME/config.json" ] || echo configured >> "${base}/calls"
case "$*" in
  --version) echo "Agent Package Manager (APM) CLI version $APM_FAKE" ;;
  *--mcp*) [ -f apm.yml ] || exit 2; echo '{}' > .mcp.json ;;
  *) mkdir -p .claude/skills/known apm_modules/x "$APM_HOME"
     echo a > .claude/skills/known/SKILL.md; echo a > apm.yml; echo a > apm_modules/x/y ;;
esac
[ -z "$APM_FAIL" ] || { echo "[x] $APM_FAIL"; exit 1; }
`,
    );
    await chmod(file, 0o755);
    vi.stubEnv('PATH', `${dirname(file)}${delimiter}/usr/bin${delimiter}/bin`);
    vi.stubEnv('APM_FAKE', '1.0.1');
    vi.stubEnv('APM_HOME', join(base, 'home'));
    await write('model/.mcp.json', { mcpServers: { docs: { command: 'docs' } } });
  });

  it('rehearses in another folder and says which files it would leave', async () => {
    await write('app/.mcp.json', '{}');
    // Such as the registry of a company.
    await write('home/config.json', '{}');

    const plan = await starter.rehearse(source(), target(), skills(), false, chosen);

    const folder = join(base, 'app');
    const install = ['apm', 'install', '--target', 'claude,codex'];
    expect(plan).toMatchObject({
      steps: [
        { command: [...install, 'you/skills/skills/known'], folder },
        { command: [...install, '--mcp', 'docs', '--', 'docs'], folder },
      ],
      files: [
        { path: '.claude/skills/known/SKILL.md', state: 'new' },
        { path: '.mcp.json', state: 'changed' },
        { path: 'apm.yml', state: 'new' },
      ],
    });
    expect(await readdir(folder)).toEqual(['.mcp.json']);
    expect(await readdir(join(base, 'home'))).toEqual(['config.json']);
    const calls = await readFile(join(base, 'calls'), 'utf8');
    expect(calls).toContain('configured');
    expect(calls).not.toContain('--force');
  });

  it('sees what is already in the place of a new file', async () => {
    await write('app/.claude/skills/known/SKILL.md', 'mine');

    const plan = await starter.rehearse(source(), target(), skills(), false, chosen);

    expect(plan).toMatchObject({
      files: [{ path: '.claude/skills/known/SKILL.md', state: 'taken' }, {}, {}],
    });
  });

  it('gives the reason of APM, and refuses what was not offered', async () => {
    vi.stubEnv('APM_FAIL', 'Blocked by the security scan');
    expect(
      await starter.rehearse(source(), target(), skills(), false, chosen),
    ).toMatchObject({
      problem: 'Blocked by the security scan',
    });

    for (const parts of [['skill other'], [], 'skill known'])
      expect(
        await starter.rehearse(source(), target(), skills(), false, { ...chosen, parts }),
      ).toEqual({ problem: expect.stringContaining('Choose again') });
  });

  it('needs APM 1.0', async () => {
    expect(await starter.findProblem()).toBeUndefined();
    vi.stubEnv('APM_FAKE', '0.9.4');
    expect(await starter.findProblem()).toContain('1.0');
    vi.stubEnv('PATH', '/usr/bin');
    expect(await starter.findProblem()).toContain('not installed');
  });

  it('runs in the repository and finds what it left', async () => {
    const plan = await starter.rehearse(source(), target(), skills(), false, chosen);
    if ('problem' in plan) throw new Error(plan.problem);
    const folder = join(base, 'app');
    const before = await starter.stamp(source(), target(), plan);

    expect(await starter.isStarted(folder)).toBe(false);
    const [first] = plan.steps;
    expect(await starter.run(first?.command ?? [], folder)).toEqual({
      ok: true,
      message: 'Done',
    });

    expect(await starter.isStarted(folder)).toBe(true);
    const after = await starter.stamp(source(), target(), plan);
    const changed = Object.keys(after.files).filter(
      (path) => after.files[path] !== before.files[path],
    );
    expect(changed.sort()).toEqual(['.claude/skills/known/SKILL.md', 'apm.yml']);
  });
});
