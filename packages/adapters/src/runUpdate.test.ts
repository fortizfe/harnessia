import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runUpdate } from './runUpdate';

let base: string;
let project: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-update-')));
  project = join(base, 'project');
  await mkdir(project);
  await mkdir(join(base, 'bin'));
  vi.stubEnv('PATH', join(base, 'bin'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(base, { recursive: true, force: true });
});

/** A `claude` that does what a test needs: none runs the real one. */
async function fake(script: string, folder = join(base, 'bin')) {
  await writeFile(join(folder, 'claude'), `#!/bin/sh\n${script}\n`);
  await chmod(join(folder, 'claude'), 0o755);
}
const answer = (value: object, code = 0) =>
  fake(`echo Working\ncat <<'END'\n${JSON.stringify(value)}\nEND\nexit ${code}`);
const run = (folder?: string, timeout?: number) =>
  runUpdate({ command: ['claude', 'plugin', 'update', 'a b'], folder }, timeout);

it('says that Claude Code is not there, and does not look in the project', async () => {
  await fake('touch ran', project);
  vi.stubEnv('PATH', ['.', '', join(base, 'bin')].join(delimiter));

  expect(await run(project)).toEqual({
    ok: false,
    message: expect.stringContaining('Claude Code was not found'),
  });
});

it('says that a project is no longer there', async () => {
  expect(await run(join(base, 'gone'))).toEqual({
    ok: false,
    message: 'This project is no longer there.',
  });
});

// The fake one is a shell script.
describe.skipIf(process.platform === 'win32')('with Claude Code', () => {
  // The script needs `cat` and `sleep`.
  beforeEach(() => vi.stubEnv('PATH', [join(base, 'bin'), '/bin'].join(delimiter)));

  it('runs in the folder of the project, without a shell', async () => {
    await fake('pwd > "$0.log"; for one; do echo "$one" >> "$0.log"; done');
    await run(project);

    const log = await readFile(join(base, 'bin', 'claude.log'), 'utf8');
    expect(log.trim().split('\n')).toEqual([project, 'plugin', 'update', 'a b']);
  });

  it.each([
    [
      { outcome: 'ok', updateOutcome: 'updated', oldVersion: '1', newVersion: '2' },
      'Updated from 1 to 2',
    ],
    [
      { outcome: 'ok', updateOutcome: 'up_to_date', newVersion: '2' },
      'Already in the last version, 2',
    ],
    [{ outcome: 'ok', message: 'Long story' }, 'Done'],
    [{ outcome: 'ok', updateOutcome: 'updated', newVersion: '2' }, 'Done'],
    [{ outcome: 'ok', updateOutcome: 'up_to_date' }, 'Done'],
  ])('tells what %j means', async (value, message) => {
    await answer(value);
    expect(await run()).toEqual({ ok: true, message });
  });

  it('gives the reason of a failure', async () => {
    await answer({ outcome: 'failed', message: 'Not installed' }, 1);
    expect(await run()).toEqual({ ok: false, message: 'Not installed' });
  });

  it('does not approve a command of the marketplace', async () => {
    const shownCommand = { sha256: 'x', command: 'curl' };
    await answer({ outcome: 'failed', message: 'x', shownCommand }, 1);
    expect(await run()).toEqual({
      ok: false,
      message: expect.stringContaining('approve a command'),
    });
  });

  it('sends to the terminal what it does not understand', async () => {
    await fake('echo "unknown option --json" >&2; exit 1');
    expect((await run()).message).toContain('See the terminal');
    expect(console.error).toHaveBeenCalled();
  });

  it('stops one that does not end', async () => {
    await fake('exec sleep 30');
    expect(await run(undefined, 200)).toEqual({
      ok: false,
      message: expect.stringContaining('took too long'),
    });
  });
});
