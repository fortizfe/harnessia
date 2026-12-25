import { spawn, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Runs the built command: `npm test` builds it first.
const command = fileURLToPath(new URL('../dist/main.js', import.meta.url));
let configDir: string;

beforeAll(async () => {
  configDir = await mkdtemp(join(tmpdir(), 'harnessia-cli-'));
  await mkdir(join(configDir, 'skills', 'one'), { recursive: true });
  await writeFile(
    join(configDir, 'skills', 'one', 'SKILL.md'),
    '---\nname: one\ndescription: First\n---\n',
  );
});

afterAll(() => rm(configDir, { recursive: true, force: true }));

const run = (...args: string[]) =>
  spawnSync(process.execPath, [command, ...args], {
    encoding: 'utf8',
    env: { ...process.env, CLAUDE_CONFIG_DIR: configDir },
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

  it('serves the panel, even when no browser can be opened', async () => {
    // An empty PATH leaves the command without `open` or `xdg-open`.
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => key.toUpperCase() !== 'PATH'),
    );
    const child = spawn(process.execPath, [command], {
      env: { ...env, PATH: '', CLAUDE_CONFIG_DIR: configDir },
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
