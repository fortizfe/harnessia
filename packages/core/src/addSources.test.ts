import {
  chmod,
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SkillRoot } from './model';
import { scan } from './scan';
import { commitAll, git, writeSkill } from './testing';

let base: string;
let skills: string;
let repo: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-sources-')));
  skills = join(base, 'agent', 'skills');
  repo = join(base, 'repo');
  await mkdir(skills, { recursive: true });
  await mkdir(repo);
  git(repo, 'init', '-q');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(base, { recursive: true, force: true });
});

const versioned = '---\ndescription: d\nmetadata:\n  version: 1.0\n---\n';
const link = (target: string, name: string) =>
  symlink(target, join(skills, name), 'junction');
const scanSkills = () => scanRoots({ path: skills, scope: 'personal' });
const scanRoots = (...roots: SkillRoot[]) =>
  scan([{ id: 'test', name: 'Agent', locate: async () => ({ roots, warnings: [] }) }]);

async function linkFromRepository(name: string, content?: string) {
  const folder = await writeSkill(join(repo, name), content);
  await link(folder, name);
  return folder;
}

describe('origin and version', () => {
  it('uses the repository and its last commit', async () => {
    const folder = await linkFromRepository('one');
    git(repo, 'remote', 'add', 'origin', 'https://u:secret@github.com/you/repo.git');
    const commit = commitAll(repo);

    const result = await scanSkills();

    expect(result.warnings).toEqual([]);
    expect(result.skills).toMatchObject([
      {
        realPath: folder,
        installations: [{ path: join(skills, 'one') }],
        origin: { kind: 'repository', name: 'you/repo', path: repo },
        version: { value: commit, source: 'commit' },
      },
    ]);
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('prefers metadata.version, and keeps the repository', async () => {
    await linkFromRepository('one', versioned);
    commitAll(repo);

    expect((await scanSkills()).skills).toMatchObject([
      { origin: { kind: 'repository' }, version: { value: '1.0', source: 'metadata' } },
    ]);
  });

  it('uses the declared origin and the content of an installed skill', async () => {
    await writeSkill(join(skills, 'one'));
    const lock = { skills: { one: { source: 'you/skills' } } };
    await writeFile(join(base, 'agent', '.skill-lock.json'), JSON.stringify(lock));

    expect((await scanSkills()).skills).toMatchObject([
      {
        origin: { kind: 'declared', name: 'you/skills' },
        version: { value: expect.stringMatching(/^[0-9a-f]{64}$/), source: 'hash' },
      },
    ]);
  });

  it('does not guess the origin of an untracked skill', async () => {
    await writeSkill(join(repo, 'tracked'));
    commitAll(repo);
    await linkFromRepository('one');

    expect((await scanSkills()).skills).toMatchObject([
      { origin: { kind: 'unknown' }, version: { source: 'hash' } },
    ]);
  });

  it('explains once that git is missing, and goes on', async () => {
    await linkFromRepository('one');
    await linkFromRepository('two', versioned);
    commitAll(repo);
    vi.stubEnv('PATH', base);

    const result = await scanSkills();

    expect(result.warnings).toMatchObject([
      {
        kind: 'git-missing',
        paths: [repo],
        message: expect.stringContaining('not installed'),
      },
    ]);
    expect(result.skills).toMatchObject([
      { origin: { kind: 'unknown' }, version: { source: 'hash' } },
      { origin: { kind: 'unknown' }, version: { source: 'metadata' } },
    ]);
  });

  it('uses the version and name of the plugin, after metadata', async () => {
    const plugin = { name: 'tools@market', version: '2.1', file: '/installed.json' };
    await writeSkill(join(skills, 'one'));
    await writeSkill(join(skills, 'two'), versioned);
    await writeSkill(join(base, 'single'));

    const { skills: found } = await scanRoots(
      { path: skills, scope: 'plugin', project: '/p', plugin },
      { path: join(base, 'single'), scope: 'plugin', plugin, isSkill: true },
    );

    const origin = { kind: 'declared', name: 'tools@market', file: '/installed.json' };
    expect(found).toMatchObject([
      {
        name: 'one',
        installations: [{ scope: 'plugin', project: '/p', plugin }],
        origin,
        version: { value: '2.1', source: 'plugin' },
      },
      { name: 'single', origin, version: { source: 'plugin' } },
      { name: 'two', origin, version: { source: 'metadata' } },
    ]);
  });

  it('does not need git when no skill is in a repository', async () => {
    await writeSkill(join(skills, 'one'));
    vi.stubEnv('PATH', base);

    expect((await scanSkills()).warnings).toEqual([]);
  });

  it('warns about a repository git cannot read, and goes on with the rest', async () => {
    await linkFromRepository('good');
    commitAll(repo);
    const broken = join(base, 'broken');
    await mkdir(join(broken, '.git'), { recursive: true });
    await link(await writeSkill(join(broken, 'bad')), 'bad');

    const result = await scanSkills();

    expect(result.warnings).toMatchObject([{ kind: 'git-failed', paths: [broken] }]);
    expect(result.skills).toMatchObject([
      { name: 'bad', origin: { kind: 'unknown' }, version: { source: 'hash' } },
      { name: 'good', origin: { kind: 'repository' }, version: { source: 'commit' } },
    ]);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)(
    'has no version when a file cannot be read',
    async () => {
      const folder = await writeSkill(join(skills, 'one'));
      await writeFile(join(folder, 'private.md'), 'x');
      await chmod(join(folder, 'private.md'), 0o000);

      const { skills: found } = await scanSkills();

      expect(found).toHaveLength(1);
      expect(found[0]?.version).toBeUndefined();
    },
  );
});
