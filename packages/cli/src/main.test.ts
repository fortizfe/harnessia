import { spawn, spawnSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commitAll, git } from '@harnessia/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Runs the built command: `npm test` builds it first.
const command = fileURLToPath(new URL('../dist/main.js', import.meta.url));
let home: string;
let configDir: string;

beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-cli-')));
  configDir = join(home, '.claude');
  await mkdir(join(configDir, 'skills', 'one'), { recursive: true });
  await writeFile(
    join(configDir, 'skills', 'one', 'SKILL.md'),
    '---\nname: one\ndescription: First\n---\n',
  );
});

afterEach(() => rm(home, { recursive: true, force: true }));

/** Keeps the command away from the real home of who runs the tests. */
const ownHome = () => ({
  HOME: home,
  USERPROFILE: home,
  APPDATA: join(home, 'AppData'),
  CLAUDE_CONFIG_DIR: configDir,
});

const runIn = (cwd: string, ...args: string[]) =>
  spawnSync(process.execPath, [command, ...args], {
    encoding: 'utf8',
    cwd,
    env: { ...process.env, ...ownHome() },
  });
const run = (...args: string[]) => runIn(home, ...args);

describe('harnessia', () => {
  it('prints the scan as JSON and nothing else', () => {
    const { status, stdout, stderr } = run('--json');

    expect(stderr).toBe('');
    expect(status).toBe(0);
    expect(JSON.parse(stdout)).toMatchObject({
      skills: [{ name: 'one', summary: 'First' }],
      warnings: [],
    });
  });

  it('looks for projects in the usual folders, and in the saved ones after that', async () => {
    for (const folder of ['code', 'work']) {
      const skill = join(home, folder, 'app', '.claude', 'skills', `in-${folder}`);
      await mkdir(skill, { recursive: true });
      await writeFile(join(skill, 'SKILL.md'), '');
    }
    const cwd = join(home, 'code', 'app', '.claude');
    const names = () => {
      const env = { ...process.env, ...ownHome() };
      const { stdout } = spawnSync(process.execPath, [command, '--json'], {
        encoding: 'utf8',
        cwd,
        env,
      });
      return JSON.parse(stdout).skills.map((skill: { name: string }) => skill.name);
    };
    expect(names()).toEqual(['in-code', 'one']);

    const parent = join(home, process.platform === 'win32' ? 'AppData' : '.config');
    await mkdir(join(parent, 'harnessia'), { recursive: true });
    const folders = [join(home, 'work')];
    await writeFile(
      join(parent, 'harnessia', 'config.json'),
      JSON.stringify({ folders }),
    );
    expect(names()).toEqual(['in-work', 'one']);
  });

  it('serves the panel, even when no browser can be opened', async () => {
    // An empty PATH leaves the command without `open` or `xdg-open`.
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'),
    );
    const child = spawn(process.execPath, [command], {
      cwd: home,
      env: { ...env, PATH: '', ...ownHome() },
    });
    try {
      const url = await new Promise<string>((resolve, reject) => {
        let output = '';
        child.stdout.on('data', (chunk) => {
          output += chunk;
          const found = /http:\/\/127\.0\.0\.1:\d+\/#[\w-]+/.exec(output);
          if (found) resolve(found[0]);
        });
        child.on('close', () => reject(new Error(`Stopped: ${output}`)));
      });

      expect(await (await fetch(url)).text()).toContain('<title>Harnessia</title>');
      const { origin, hash } = new URL(url);
      const headers = { 'X-Harnessia-Token': hash.slice(1) };
      expect(await (await fetch(`${origin}/api/scan`, { headers })).json()).toMatchObject(
        {
          skills: [{ name: 'one' }],
        },
      );
    } finally {
      child.kill();
      // Windows does not delete the folder a running program is in.
      await new Promise((done) => child.on('close', done));
    }
  });

  it('ends quietly when the reader closes the pipe early', async () => {
    const child = spawn(process.execPath, [command, '--json'], {
      env: { ...process.env, ...ownHome() },
    });
    child.stdout.destroy();
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    const status = await new Promise((done) => child.on('close', done));

    expect(stderr).toBe('');
    expect(status).toBe(0);
  });

  it('writes a report, and never over another file', async () => {
    const first = run('--report');

    expect(first.stderr).toBe('');
    expect(first.status).toBe(0);
    const [name = ''] = (await readdir(home)).filter((one) => one.endsWith('.html'));
    expect(name).toMatch(/^harnessia-report-\d{4}-\d\d-\d\d\.html$/);
    expect(first.stdout).toContain(join(home, name));
    expect(first.stdout).toContain('names of your repositories and skills');
    expect(await readFile(join(home, name), 'utf8')).not.toContain(home);

    await writeFile(join(home, name), 'mine');
    const second = run('--report');
    expect(second.status).toBe(1);
    expect(second.stdout).toBe('');
    expect(second.stderr).toContain('already exists');
    expect(await readFile(join(home, name), 'utf8')).toBe('mine');
  });

  it('says where it has looked when there are no skills', async () => {
    await rm(join(configDir, 'skills'), { recursive: true });
    expect(run('--report').stdout).toContain(home);
  });

  it('compares the harness of two commits, as text or as JSON', async () => {
    const repo = join(home, 'app');
    await mkdir(join(repo, 'src'), { recursive: true });
    git(repo, 'init', '-q');
    await writeFile(join(repo, 'src', 'a.md'), 'x');
    const from = commitAll(repo);
    await writeFile(join(repo, 'AGENTS.md'), 'Be brief');
    const to = commitAll(repo);

    // From any folder of it.
    const inside = join(repo, 'src');
    expect(runIn(inside, '--diff', from).stdout).toContain('Added `AGENTS.md`');
    expect(runIn(inside, '--diff', `${to}..${to}`).stdout).toContain('Nothing changes');
    const { stdout } = runIn(inside, '--diff', `${from}..HEAD`, '--json');
    expect(JSON.parse(stdout)).toMatchObject({ from, to });

    for (const [folder, range, reason] of [
      [repo, 'nope', '"nope" is not a commit'],
      [home, 'HEAD', 'not inside a Git repository'],
    ] as const) {
      const failed = runIn(folder, '--diff', range);
      expect(failed.status).toBe(1);
      expect(failed.stdout).toBe('');
      expect(failed.stderr).toContain(reason);
    }
  });

  it.each([
    [['--nope']],
    [['extra']],
    [['--json', '--report']],
    [['--diff', 'a', '--report']],
    [['--diff', '']],
    [['--diff', 'a...b']],
  ])('shows the usage for %j', (args) => {
    const { status, stdout, stderr } = run(...args);

    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toContain('Usage: harnessia [--json | --report | --diff');
  });
});
