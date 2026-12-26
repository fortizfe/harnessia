import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

const run = (...args: string[]) =>
  spawnSync(process.execPath, [command, ...args], {
    encoding: 'utf8',
    cwd: home,
    env: { ...process.env, ...ownHome() },
  });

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
      env: { ...process.env, CLAUDE_CONFIG_DIR: configDir },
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

  it.each([[['--nope']], [['extra']]])('shows the usage for %j', (args) => {
    const { status, stdout, stderr } = run(...args);

    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toContain('Usage: harnessia [--json]');
  });
});
