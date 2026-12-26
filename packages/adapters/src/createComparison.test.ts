import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Repository } from '@harnessia/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createComparison } from './createComparison';
import { listBaseParts } from './listBaseParts';

// The lockfiles in `fixtures` are from APM 1.0.1, without the part on deployments. The
// commit of the base is that of each test.
const LINT = 'cdeca843bd0d99ab978f97d254cf68d5d6a35ed4';
const skill = (name: string) => {
  const title = `${name[0]?.toUpperCase()}${name.slice(1)}`;
  return `---\nname: ${name}\ndescription: ${title}\n---\n# ${title}\n`;
};

let folder: string;
let base: string;
let app: string;
let commit: string;

const git = (...args: string[]) => {
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
  const all = ['-C', base, '-c', 'core.autocrlf=false', ...identity, ...args];
  return execFileSync('git', all, { encoding: 'utf8' }).trim();
};
async function write(root: string, path: string, content: string) {
  const file = join(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
}
function commitBase() {
  git('add', '-A');
  git('commit', '-qm', 'x');
  return git('rev-parse', 'HEAD');
}
const repository = (id: string, path: string): Repository =>
  ({
    id,
    path,
    url: `https://github.com/acme-harnessia-test/${id}`,
  }) as unknown as Repository;

/** A project as APM leaves it. */
async function install(fixture: 'whole' | 'parts', names: string[]) {
  const text = await readFile(
    join(import.meta.dirname, 'fixtures', `${fixture}.apm.lock.yaml`),
    'utf8',
  );
  await write(app, 'apm.lock.yaml', text.replaceAll('BASE_COMMIT', commit));
  for (const name of names)
    for (const agent of ['.claude', '.agents'])
      await write(app, `${agent}/skills/${name}/SKILL.md`, skill(name));
  const docs = { type: 'http', url: 'https://example.com/mcp' };
  const files = {
    type: 'stdio',
    command: 'npx',
    args: ['files'],
    env: { FILES: 'mine' },
  };
  if (fixture === 'whole')
    await write(app, '.mcp.json', JSON.stringify({ mcpServers: { docs, files } }));
}
const change = (path: string, from: string, to: string) =>
  readFile(join(app, path), 'utf8').then((text) => {
    expect(text).toContain(from);
    return write(app, path, text.replaceAll(from, to));
  });

async function compare() {
  const team = repository('team', base);
  const project = await createComparison(team, await listBaseParts(team), {
    id: 'base',
    kind: 'package',
    name: 'team',
  })(repository('app', app));
  /** What is not as the base says, by the name of the part. */
  const differences = Object.fromEntries(
    project.parts.flatMap(({ part, ...rest }) =>
      Object.keys(rest).length > 0 ? [[part.replace(/.*[/ ]/, ''), rest]] : [],
    ),
  );
  return { ...project, differences };
}

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-map-')));
  base = join(folder, 'team');
  app = join(folder, 'app');
  await mkdir(app);
  await mkdir(base);
  git('init', '-q', '-b', 'main');
  await write(base, 'skills/one/SKILL.md', skill('one'));
  await write(base, 'skills/two/SKILL.md', skill('two'));
  await write(
    base,
    'apm.yml',
    `dependencies:
  apm: ['acme-harnessia-test/tools/lint#${LINT}']
  mcp:
    - { name: docs, registry: false, transport: http, url: 'https://example.com/mcp' }
    - { name: files, registry: false, transport: stdio, command: npx, args: [files] }
`,
  );
  commit = commitBase();
});
afterEach(() => rm(folder, { recursive: true, force: true }));

const ONE = '.claude/skills/one/SKILL.md';

describe('a project with the whole base', () => {
  beforeEach(() => install('whole', ['one', 'two', 'lint']));

  it('is up to date, also after a commit that does not change its parts', async () => {
    expect(await compare()).toMatchObject({ differences: {}, extras: 0 });
    expect((await compare()).parts).toHaveLength(5);

    await write(base, 'README.md', 'x');
    commitBase();
    expect((await compare()).differences).toEqual({});
  });

  it('is up to date with the line endings of Windows, as APM says', async () => {
    await write(app, ONE, skill('one').replaceAll('\n', '\r\n'));

    expect((await compare()).differences).toEqual({});
  });

  it('has files that changed or are gone', async () => {
    await write(app, ONE, 'mine');
    await rm(join(app, '.agents/skills/two/SKILL.md'));

    expect((await compare()).differences).toEqual({
      one: { modified: [ONE] },
      two: { modified: ['.agents/skills/two/SKILL.md'] },
    });
  });

  it('is out of date in what the base has changed, and says both things', async () => {
    await write(base, 'skills/one/SKILL.md', 'new');
    await write(base, 'skills/three/SKILL.md', 'new');
    const expected = commitBase();
    await write(app, ONE, 'mine');

    expect((await compare()).differences).toEqual({
      one: { outdated: { installed: commit, expected }, modified: [ONE] },
      three: { isMissing: true },
    });
  });

  it('cannot be compared with a commit that is not in the base', async () => {
    await change('apm.lock.yaml', commit, 'f'.repeat(40));

    expect((await compare()).differences).toEqual({
      one: { unknown: expect.stringContaining('Update it with Git') },
      two: { unknown: expect.stringContaining('Update it with Git') },
    });
  });

  it('can come from another branch of the base', async () => {
    git('checkout', '-qb', 'other');
    await write(base, 'skills/one/SKILL.md', 'other');
    const other = commitBase();
    git('checkout', '-q', 'main');
    await change('apm.lock.yaml', commit, other);

    expect((await compare()).differences).toEqual({
      one: { unknown: expect.stringContaining('another branch') },
    });
  });

  it('has servers that are gone or changed', async () => {
    const files = { command: 'npx', args: ['other'] };
    await write(app, '.mcp.json', JSON.stringify({ mcpServers: { files } }));
    expect((await compare()).differences).toEqual({
      docs: { modified: ['.mcp.json'] },
      files: { modified: ['.mcp.json'] },
    });

    await install('whole', []);
    const manifest = await readFile(join(base, 'apm.yml'), 'utf8');
    await write(base, 'apm.yml', manifest.replace('com/mcp', 'com/v2/mcp'));
    expect((await compare()).differences).toEqual({
      docs: { outdated: expect.anything() },
    });
  });

  it('is never read out of its folder', async () => {
    const outside = join(folder, 'outside');
    await write(outside, 'SKILL.md', skill('one'));
    await rm(join(app, '.claude/skills/one'), { recursive: true });
    await symlink(outside, join(app, '.claude/skills/one'), 'junction');
    await change(
      'apm.lock.yaml',
      '.agents/skills/two/',
      '.agents/skills/two/../../../../',
    );

    expect((await compare()).differences).toMatchObject({
      one: { modified: [ONE] },
      two: { modified: [expect.stringContaining('..')] },
    });
  });
});

it('compares the parts that a project has, and counts what is not of the base', async () => {
  await install('parts', ['one', 'lint']);
  expect(await compare()).toMatchObject({
    differences: {
      two: { isMissing: true },
      docs: { isMissing: true },
      files: { isMissing: true },
    },
    extras: 0,
  });

  // The base now asks for another version, and the project has something else.
  const manifest = await readFile(join(base, 'apm.yml'), 'utf8');
  await write(base, 'apm.yml', manifest.replace(LINT, 'a'.repeat(40)));
  const lock = await readFile(join(app, 'apm.lock.yaml'), 'utf8');
  await write(app, 'apm.lock.yaml', `${lock.trimEnd()}\n  - repo_url: other/thing\n`);
  expect(await compare()).toMatchObject({
    differences: { lint: { outdated: { installed: LINT, expected: 'a'.repeat(40) } } },
    extras: 1,
  });

  await write(base, 'apm.yml', manifest.replace(`#${LINT}`, ''));
  expect((await compare()).differences.lint).toEqual({
    unknown: 'The base does not fix its version.',
  });
});

it.each([
  [undefined, 'It has no apm.lock.yaml.'],
  ['- a list', 'Its apm.lock.yaml is not valid.'],
  ['{', 'Its apm.lock.yaml is not valid.'],
  ["lockfile_version: '5'", expect.stringContaining('too new')],
])('cannot compare a project whose lockfile is %j', async (text, problem) => {
  if (text) await write(app, 'apm.lock.yaml', text);

  expect(await compare()).toMatchObject({ problem, parts: [], extras: 0 });
});

it('sees the changes in a plugin, which APM writes down as a whole', async () => {
  await write(base, 'apm.yml', 'dependencies: { apm: [you/market/plugins/notes#abc] }');
  // The hash is as APM 1.0.1 makes it: checked with a real plugin.
  const files = { LICENSE: 'free\n', 'commands/note.md': '# Note\n' };
  const root = '.agents/plugins/notes';
  for (const [path, content] of Object.entries(files))
    await write(app, `${root}/${path}`, content);
  const lock = (hash: string) =>
    write(
      app,
      'apm.lock.yaml',
      `dependencies:
  - repo_url: you/market
    virtual_path: plugins/notes
    resolved_commit: ${'a'.repeat(40)}
    resolved_ref: abc
    package_type: marketplace_plugin
    ${hash}
`,
    );
  await lock(
    `native_plugin: { root: ${root}, fingerprint: 'sha256:8ac673a9f39d6e10697419defbc7031e0b6c436abb28b4f93a9fd009db303c5d' }`,
  );
  const notes = async () => (await compare()).differences.notes;

  expect(await notes()).toBeUndefined();
  await write(app, `${root}/commands/more.md`, 'mine');
  expect(await notes()).toEqual({ modified: [root] });
  await rm(join(app, root), { recursive: true });
  expect(await notes()).toEqual({ modified: [root] });

  await lock('');
  expect(await notes()).toEqual({ unknown: expect.stringContaining('its files') });
});

it('also compares the servers that have to be added by hand', async () => {
  await install('whole', ['one', 'two', 'lint']);
  await write(
    base,
    'apm.yml',
    `dependencies:
  mcp:
    - { name: secret, registry: false, transport: stdio, command: x, args: ['--token=a'] }
    - { name: docs, version: 1.0.0 }
`,
  );

  expect((await compare()).differences).toEqual({ secret: { isMissing: true } });
});
