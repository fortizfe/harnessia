import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import type { Repository } from '@harnessia/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { starter } from './starter';

let root: string;
let old: string;
const base = () => repository('team');
const project = () => repository('app');
const repository = (id: string) =>
  ({
    id,
    name: id,
    path: join(root, id),
    url: `https://github.com/you/${id}`,
  }) as unknown as Repository;
const git = (id: string, ...args: string[]) => {
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
  const all = ['-C', join(root, id), ...identity, '-c', 'core.autocrlf=false', ...args];
  return execFileSync('git', all, { encoding: 'utf8' }).trim();
};
async function write(path: string, content: string) {
  const file = join(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
  return file;
}
const read = (path: string) => readFile(join(root, path), 'utf8');
function commit(id: string) {
  git(id, 'add', '-A');
  git(id, 'commit', '-qm', 'x');
  return git(id, 'rev-parse', 'HEAD');
}
/** As if it was pushed. */
function publish() {
  const last = commit('team');
  git('team', 'update-ref', 'refs/remotes/origin/main', last);
  return last;
}
const ONE = 'app/.claude/skills/one/SKILL.md';

describe.skipIf(process.platform === 'win32')('with an APM that is a script', () => {
  beforeEach(async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-renew-')));
    for (const id of ['team', 'app']) {
      await mkdir(join(root, id));
      git(id, 'init', '-q', '-b', 'main');
    }
    git('team', 'remote', 'add', 'origin', 'https://github.com/you/team');
    await write('team/apm.yml', 'name: team');
    await write('team/skills/one/SKILL.md', 'one');
    await write('team/skills/two/SKILL.md', 'two');
    old = publish();
    await write('team/skills/one/SKILL.md', 'one, better');
    publish();

    const hash = `sha256:${createHash('sha256').update('one').digest('hex')}`;
    const outside = await write('secret', 'one');
    await write(ONE, 'one');
    await write('app/.claude/skills/one/old.md', 'one');
    await symlink(outside, join(root, 'app/link'));
    await write('app/apm.yml', 'name: app');
    await write('app/.mcp.json', '{}');
    await write('app/src/index.ts', 'code');
    await write('app/.agents/plugins/x/plugin.json', '{}');
    await write(
      'app/apm.lock.yaml',
      `dependencies:
  - repo_url: you/team
    virtual_path: skills/one
    resolved_commit: ${old}
    deployed_file_hashes:
      .claude/skills/one/SKILL.md: ${hash}
      .claude/skills/one/old.md: ${hash}
`,
    );
    commit('app');

    const apm = await write(
      'bin/apm',
      `#!/bin/sh
echo "$*" >> "${root}/calls"
find . -type f -o -type l | sort > "${root}/seen"
echo 'one, better' > .claude/skills/one/SKILL.md
rm .claude/skills/one/old.md
mkdir -p .claude/skills/two; echo two > .claude/skills/two/SKILL.md
echo more >> apm.yml
[ ! -d .git ] || echo '* generated' > .gitattributes
`,
    );
    await chmod(apm, 0o755);
    vi.stubEnv('PATH', `${dirname(apm)}${delimiter}${process.env.PATH}`);
  });
  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(root, { recursive: true, force: true });
  });
  const both = ['skill skills/one', 'skill skills/two'];

  it('says what would change, from a copy with only what APM needs', async () => {
    const plan = await starter.rehearseUpdate(base(), project(), both);

    const [one, two] = [git('team', 'rev-parse', 'HEAD'), old];
    const command = [
      'apm',
      'install',
      `you/team/skills/one#${one}`,
      `you/team/skills/two#${two}`,
    ];
    expect(plan).toMatchObject({
      steps: [{ command, folder: join(root, 'app') }],
      files: [
        { path: '.claude/skills/one/old.md', state: 'removed' },
        { path: '.claude/skills/one/SKILL.md', state: 'changed' },
        { path: '.claude/skills/two/SKILL.md', state: 'new' },
        { path: '.gitattributes', state: 'new' },
        { path: 'apm.yml', state: 'changed' },
      ],
    });
    expect((await read('seen')).trim().split('\n').sort()).toEqual([
      './.agents/plugins/x/plugin.json',
      './.claude/skills/one/SKILL.md',
      './.claude/skills/one/old.md',
      './.mcp.json',
      './apm.lock.yaml',
      './apm.yml',
    ]);
    // Nothing is written in the project.
    expect(git('app', 'status', '--porcelain')).toBe('');
  });

  it('copies nothing from out of the project, whatever its lock says', async () => {
    const lock = await read('app/apm.lock.yaml');
    const more = [
      '../secret',
      '../../secret',
      'link',
      '../app/src/../../secret',
      '.',
      'src',
    ];
    await write(
      'app/apm.lock.yaml',
      lock + more.map((path) => `      ${path}: sha256:x\n`).join(''),
    );
    // They count as changed by hand, so only the other one can be chosen.
    await starter.rehearseUpdate(base(), project(), ['skill skills/two']);

    expect(await read('seen')).not.toMatch(/secret|link|src/);
  });

  it('stops if Git could not give back what would change', async () => {
    await write('app/apm.yml', 'name: mine');
    await write('app/src/index.ts', 'mine');

    const plan = await starter.rehearseUpdate(base(), project(), both);

    expect(plan).toEqual({ problem: expect.stringContaining('apm.yml') });
    expect(plan).toEqual({ problem: expect.not.stringContaining('index.ts') });
  });

  it('refuses what is up to date, changed by hand or not of the base', async () => {
    await write(ONE, 'mine');
    for (const chosen of [['skill skills/one'], ['skill x'], [], 'skill skills/two'])
      expect(await starter.rehearseUpdate(base(), project(), chosen)).toEqual({
        problem: expect.stringContaining('Choose again'),
      });
  });

  it('notices a change in the project or in the base', async () => {
    const plan = await starter.rehearseUpdate(base(), project(), both);
    if ('problem' in plan) throw new Error(plan.problem);
    const stamp = () => starter.stamp(base(), project(), plan);
    const first = await stamp();

    await write('app/src/index.ts', 'other');
    expect(await stamp()).toEqual(first);
    await write('app/.claude/skills/two/SKILL.md', 'mine');
    expect(await stamp()).not.toEqual(first);
    await rm(join(root, 'app/.claude/skills/two'), { recursive: true });
    expect(await stamp()).toEqual(first);
    await write('team/skills/two/SKILL.md', 'two, better');
    commit('team');
    expect(await stamp()).not.toEqual(first);
  });
});
