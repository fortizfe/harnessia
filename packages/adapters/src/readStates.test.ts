import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claudeCode } from './claudeCode';

let base: string;
let files: { user: string; project: string; local: string };

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'harnessia-states-'));
  const project = join(base, 'app', '.claude');
  files = {
    user: join(base, 'config', 'settings.json'),
    project: join(project, 'settings.json'),
    local: join(project, 'settings.local.json'),
  };
  vi.stubEnv('CLAUDE_CONFIG_DIR', join(base, 'config'));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(base, { recursive: true, force: true });
});

async function write(file: keyof typeof files, content: unknown) {
  await mkdir(dirname(files[file]), { recursive: true });
  await writeFile(
    files[file],
    typeof content === 'string' ? content : JSON.stringify(content),
  );
}

const read = async () => {
  const states = await claudeCode.readStates?.(join(base, 'app'));
  if (!states) throw new Error('No states');
  return states;
};
const personal = { path: '', agent: 'claude-code', scope: 'personal' as const };
const pluginSkill = (name: string, scope: 'plugin' | 'synced' = 'plugin') => ({
  ...personal,
  scope,
  plugin: { name, file: '' },
});

describe('state of a skill', () => {
  it('is on when nothing says otherwise', async () => {
    const { stateOf, warnings } = await read();

    expect(stateOf('review', personal)).toEqual({ state: 'on' });
    expect(warnings).toEqual([]);
  });

  it('comes from the file with the highest precedence that names it', async () => {
    await write('user', { skillOverrides: { a: 'off', b: 'off', c: 'name-only' } });
    await write('project', { skillOverrides: { a: 'user-invocable-only', b: 'off' } });
    await write('local', { skillOverrides: { a: 'on' } });
    const { stateOf } = await read();

    expect(stateOf('a', personal)).toEqual({ state: 'on', decidedBy: files.local });
    expect(stateOf('b', personal)).toEqual({ state: 'off', decidedBy: files.project });
    expect(stateOf('c', personal)).toEqual({ state: 'name-only', decidedBy: files.user });
  });

  it('ignores values that Claude Code does not know', async () => {
    await write('local', { skillOverrides: { a: 'maybe', b: null } });
    await write('user', { skillOverrides: { a: 'off' } });
    const { stateOf } = await read();

    expect(stateOf('a', personal).state).toBe('off');
    expect(stateOf('b', personal).state).toBe('on');
    expect(stateOf('constructor', personal)).toEqual({ state: 'on' });
  });

  it('in a plugin is that of the plugin, never the one of the skill', async () => {
    await write('user', {
      enabledPlugins: { 'a@m': true, 'b@m': true },
      skillOverrides: { review: 'off' },
    });
    await write('local', { enabledPlugins: { 'b@m': false } });
    const { stateOf } = await read();

    expect(stateOf('review', pluginSkill('a@m'))).toEqual({
      state: 'on',
      decidedBy: files.user,
    });
    expect(stateOf('review', pluginSkill('b@m'))).toEqual({
      state: 'off',
      decidedBy: files.local,
    });
    // Without an entry, a marketplace plugin stays off.
    expect(stateOf('review', pluginSkill('c@m'))).toEqual({ state: 'off' });
  });

  it('in a synced plugin is on unless a file turns it off', async () => {
    await write('project', { enabledPlugins: { 'b@synced': false } });
    const { stateOf } = await read();

    expect(stateOf('x', pluginSkill('a@market', 'synced'))).toEqual({ state: 'on' });
    expect(stateOf('x', pluginSkill('b@market', 'synced')).state).toBe('off');
  });

  it.skipIf(process.platform === 'win32')('never reads an endless file', async () => {
    await mkdir(dirname(files.project), { recursive: true });
    await symlink('/dev/zero', files.project);

    expect((await read()).stateOf('a', personal)).toEqual({ decidedBy: files.project });
  });

  it('is unknown when a file that may decide it is damaged', async () => {
    await write('project', '{ not json');
    await write('local', { skillOverrides: { a: 'off' } });
    const { stateOf, warnings } = await read();

    expect(stateOf('a', personal).state).toBe('off');
    expect(stateOf('b', personal)).toEqual({ decidedBy: files.project });
    expect(warnings).toMatchObject([{ kind: 'unreadable', paths: [files.project] }]);
  });
});
