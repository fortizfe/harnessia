import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createSettings, type Repository, type ScanResult } from '@harnessia/core';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { addBase } from './addBase';
import { chooseBase } from './chooseBase';
import { excludeProject } from './excludeProject';
import { listBaseParts } from './listBaseParts';

let base: string;
let root: string;

const git = (...args: string[]) => {
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
  const options = { encoding: 'utf8' as const };
  return execFileSync('git', ['-C', root, ...identity, ...args], options).trim();
};
async function write(path: string, content: string) {
  const file = join(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}
function publish() {
  git('add', '-A');
  git('commit', '-qm', 'x', '--allow-empty');
  git('push', '-q', join(base, 'server.git'), 'main');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return git('rev-parse', 'HEAD');
}
const repository = (more: object = {}) =>
  ({
    id: 'base',
    path: root,
    url: 'https://github.com/team/base',
    harness: { isStarted: true },
    ...more,
  }) as unknown as Repository;
const scanned = (...repositories: Repository[]) =>
  ({ repositories }) as unknown as ScanResult;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-base-')));
  root = join(base, 'repo');
  await mkdir(root);
  execFileSync('git', ['init', '-q', '--bare', join(base, 'server.git')]);
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', 'https://github.com/team/base.git');
  await write('apm.yml', 'name: base\nversion: 1.0.0\n');
});
afterEach(() => rm(base, { recursive: true, force: true }));

it('offers its skills, what it depends on and its servers', async () => {
  await write('skills/one/SKILL.md', 'one');
  await write('skills/notes/README.md', 'not a skill');
  // APM ignores it, as there are some in `skills`.
  await write('.apm/skills/hidden/SKILL.md', 'hidden');
  await write(
    'apm.yml',
    `name: base
dependencies:
  apm:
    - Other/skills/tools/two#main
    - other/plugins/three
    - other/loose#v1
    - other/latest
    - gitlab.com/other/latest
    - ./packages/four
  mcp:
    - io.example/registry
    - { name: changed, version: 1.0.0 }
    - { name: docs, registry: false, transport: http, url: 'https://example.com/mcp', headers: { Authorization: do-not-show } }
    - { name: files, registry: false, transport: stdio, command: npx, args: [files] }
    - { name: '--force' }
`,
  );
  await write(
    'apm.lock.yaml',
    `dependencies:
  - { repo_url: other/skills, virtual_path: tools/two, resolved_commit: abc, package_type: claude_skill }
  - { repo_url: other/plugins, virtual_path: three, resolved_commit: def, package_type: marketplace_plugin }
`,
  );
  const commit = publish();

  const parts = await listBaseParts(repository());

  const reason = expect.any(String);
  const note = expect.any(String);
  expect(parts.map(({ id, place, isOwn, declared, ...part }) => part)).toEqual([
    { kind: 'skill', name: 'one', reference: `team/base/skills/one#${commit}` },
    { kind: 'skill', name: 'two', reference: 'Other/skills/tools/two#abc' },
    { kind: 'plugin', name: 'three', reference: 'other/plugins/three#def' },
    { kind: 'package', name: 'loose', reference: 'other/loose#v1' },
    { kind: 'package', name: 'latest', reference: 'other/latest', note },
    { kind: 'package', name: 'latest', reference: 'gitlab.com/other/latest', note },
    { kind: 'package', name: './packages/four', reason },
    {
      kind: 'server',
      name: 'io.example/registry',
      server: ['--mcp', 'io.example/registry'],
    },
    { kind: 'server', name: 'changed', reason },
    {
      kind: 'server',
      name: 'docs',
      note: 'Its values are not copied. Set AUTHORIZATION.',
      server: expect.arrayContaining(['--url', 'https://example.com/mcp']),
    },
    { kind: 'server', name: 'files', server: ['--mcp', 'files', '--', 'npx', 'files'] },
    { kind: 'server', name: '--force', reason },
  ]);
  expect(JSON.stringify(parts)).not.toContain('do-not-show');

  const result = await addBase(scanned(repository()), { base: root });
  expect(result.base).toMatchObject({ path: root, repository: 'base' });
  expect(result.base).not.toHaveProperty('unpublished');
  expect(JSON.stringify(result.base)).not.toContain('--url');
});

it('never shows the credentials of an address, even if it does not know its form', async () => {
  const secrets = ['https://u:SECRET@h.com/a b', 'ftp://SECRET@h/x', 'u:SEC@SECRET@x'];
  await write(
    'apm.yml',
    JSON.stringify({
      dependencies: {
        apm: [...secrets, { git: 'ftp://h/x?token=SECRET' }, 'review@market'],
        mcp: secrets,
      },
    }),
  );

  const parts = await listBaseParts(repository());

  expect(JSON.stringify(parts)).not.toContain('SECRET');
  expect(parts.map(({ name }) => name)).toContain('review@market');
});

it('looks in the other folder of APM, and says what is not pushed', async () => {
  await write('.apm/skills/one/SKILL.md', 'one');
  publish();
  await write('.apm/skills/one/SKILL.md', 'two');

  const { base: found } = await addBase(scanned(repository()), { base: root });

  expect(found).toMatchObject({
    unpublished: 'It has changes that are not committed.',
    parts: [
      { kind: 'skill', name: 'one', reason: 'It has changes that are not committed.' },
    ],
  });
});

it('is still the base when the scan does not have it', async () => {
  expect(await addBase(scanned(), {})).not.toHaveProperty('base');
  expect((await addBase(scanned(), { base: root })).base).toEqual({
    path: root,
    problem: expect.stringContaining('not in the last scan'),
    parts: [],
    projects: [],
    excluded: [],
  });
});

it('is only saved if it can be used', async () => {
  const settings = createSettings(join(base, 'config.json'));
  const saved = async () => (await settings.read()).saved.base;

  const unstarted = repository({ harness: { isStarted: false } });
  expect(await chooseBase(settings, unstarted)).toBe('It has no apm.yml.');
  expect(await chooseBase(settings, repository({ url: undefined }))).toContain('remote');
  await write('apm.yml', '- not: fields');
  expect(await chooseBase(settings, repository())).toContain('not valid');
  expect(await saved()).toBeUndefined();

  await write('apm.yml', 'name: base');
  expect(await chooseBase(settings, repository())).toBeUndefined();
  expect(await saved()).toBe(root);
  await excludeProject(settings, '/one', true);
  await excludeProject(settings, '/two', true);
  await excludeProject(settings, '/one', false);
  expect((await settings.read()).saved).toEqual({ base: root, excluded: ['/two'] });
  await chooseBase(settings);
  expect(await saved()).toBeUndefined();

  // Saving would lose the folders that are written there.
  const damaged = '{"folders":["/code",7]}';
  await writeFile(settings.file, damaged);
  expect(await chooseBase(settings, repository())).toContain('not valid');
  expect(await excludeProject(settings, root, true)).toContain('not valid');
  expect(await readFile(settings.file, 'utf8')).toBe(damaged);
});
