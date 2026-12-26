import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scan } from './scan';
import { commitAll, fingerprint, git, writeSkill } from './testing';

let base: string;
let skills: string;
let repo: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-repos-')));
  skills = join(base, 'agent', 'skills');
  repo = join(base, 'code', 'repo');
  await mkdir(skills, { recursive: true });
  await mkdir(repo, { recursive: true });
  git(repo, 'init', '-q', '-b', 'main');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(base, { recursive: true, force: true });
});

const run = (...repositories: string[]) =>
  scan([
    {
      id: 'test',
      name: 'Agent',
      locate: async () => ({
        roots: [{ path: skills, scope: 'personal' }],
        warnings: [],
        repositories,
      }),
    },
  ]);

const only = async (...repositories: string[]) =>
  (await run(...repositories)).repositories[0];

describe('repositories of a scan', () => {
  it('gives branch, last commit, remote and local changes', async () => {
    await writeFile(join(repo, 'a'), 'x');
    const id = commitAll(repo);
    git(repo, 'remote', 'add', 'origin', 'https://u:secret@github.com/you/repo.git');

    expect(await only(repo)).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{16}$/),
      name: 'you/repo',
      path: repo,
      url: 'https://github.com/you/repo.git',
      state: {
        branch: 'main',
        commit: {
          id,
          date: expect.stringMatching(/^2026-01-02T/),
          subject: 'change',
        },
        modified: false,
        activity: expect.any(Array),
      },
      skills: [],
      loaded: [],
      harness: {
        isStarted: false,
        plugins: [],
        instructions: [],
        servers: [],
        hooks: [],
      },
    });

    await writeFile(join(repo, 'new'), 'x');
    expect((await only(repo))?.state?.modified).toBe(true);
  });

  it('tells what changed in each file, and a new folder as one change', async () => {
    for (const name of ['gone', 'removed', 'staged', 'touched'])
      await writeFile(join(repo, name), 'x');
    commitAll(repo);
    expect((await only(repo))?.state).not.toHaveProperty('changes');

    await rm(join(repo, 'gone'));
    git(repo, 'rm', '-q', 'removed');
    await writeFile(join(repo, 'staged'), 'y');
    await writeFile(join(repo, 'added'), 'x');
    git(repo, 'add', 'staged', 'added');
    await writeFile(join(repo, 'touched'), 'y');
    await writeSkill(join(repo, 'folder'));
    await writeFile(join(repo, 'folder', 'other'), 'x');
    await writeFile(join(repo, ' años b'), 'x');

    const changes = (await only(repo))?.state?.changes;
    expect(changes?.total).toBe(7);
    const files = changes?.files.map(({ path, status }) => [path.normalize(), status]);
    expect(Object.fromEntries(files ?? [])).toEqual({
      added: 'new',
      gone: 'deleted',
      removed: 'deleted',
      staged: 'modified',
      touched: 'modified',
      'folder/': 'new',
      ' años b': 'new',
    });
  });

  it('tells the files in conflict', async () => {
    await writeFile(join(repo, 'a'), 'x');
    commitAll(repo);
    git(repo, 'checkout', '-q', '-b', 'other');
    await writeFile(join(repo, 'a'), 'y');
    commitAll(repo);
    git(repo, 'checkout', '-q', 'main');
    await writeFile(join(repo, 'a'), 'z');
    commitAll(repo);
    expect(() => git(repo, 'merge', '-q', 'other')).toThrow();

    expect((await only(repo))?.state?.changes).toEqual({
      total: 1,
      files: [{ path: 'a', status: 'conflicted' }],
    });
  });

  it('gives the first 100 changes and how many there are', async () => {
    for (let i = 0; i < 110; i += 1) await writeFile(join(repo, `file-${i}`), 'x');

    const changes = (await only(repo))?.state?.changes;
    expect(changes?.total).toBe(110);
    expect(changes?.files).toHaveLength(100);
  });

  it('lists a repository with no remote, no commits or no branch', async () => {
    expect(await only(repo)).toMatchObject({
      name: 'repo',
      state: { branch: 'main', modified: false },
    });
    expect((await only(repo))?.state).not.toHaveProperty('commit');

    await writeFile(join(repo, 'a'), 'x');
    commitAll(repo);
    git(repo, 'checkout', '-q', '--detach');

    expect((await only(repo))?.state).not.toHaveProperty('branch');
  });

  it('lists a repository git cannot read, and says so', async () => {
    const broken = join(base, 'code', 'broken');
    await mkdir(join(broken, '.git'), { recursive: true });

    const result = await run(broken);

    expect(result.repositories).toMatchObject([{ name: 'broken', skills: [] }]);
    expect(result.repositories[0]).not.toHaveProperty('state');
    expect(result.warnings).toMatchObject([{ kind: 'git-failed', paths: [broken] }]);
  });

  it('tells apart the skills it tracks that are not installed', async () => {
    const one = await writeSkill(join(repo, 'skills', 'one'));
    await writeSkill(join(repo, 'skills', 'two'), '---\ndescription: Spare\n---\n');
    await mkdir(join(repo, 'skills', 'linked'));
    await writeFile(join(base, 'secret'), 'secret');
    await symlink(
      join(base, 'secret'),
      join(repo, 'skills', 'linked', 'SKILL.md'),
      'file',
    );
    commitAll(repo);
    await symlink(one, join(skills, 'one'), 'junction');
    // Found in the repository because a skill of it is installed.
    const result = await run();

    expect(result.skills.map((s) => s.name)).toEqual(['one']);
    expect(result.availableSkills).toMatchObject([
      {
        name: 'two',
        summary: 'Spare',
        installations: [],
        origin: { kind: 'repository', path: repo },
        version: { source: 'commit' },
      },
    ]);
    expect(result.repositories[0]?.skills).toEqual([
      result.skills[0]?.id,
      result.availableSkills[0]?.id,
    ]);
  });

  it('lists name and path when git is not there', async () => {
    vi.stubEnv('PATH', base);

    const result = await run(repo);

    expect(result.repositories).toEqual([
      {
        id: expect.any(String),
        name: 'repo',
        path: repo,
        skills: [],
        loaded: [],
        harness: {
          isStarted: false,
          plugins: [],
          instructions: [],
          servers: [],
          hooks: [],
        },
      },
    ]);
    expect(result.warnings).toMatchObject([{ kind: 'git-missing' }]);
  });
});

it('changes nothing in the repository nor in the skills', async () => {
  const one = await writeSkill(join(repo, 'one'));
  commitAll(repo);
  await symlink(one, join(skills, 'one'), 'junction');
  const before = [await fingerprint(repo), await fingerprint(skills)];

  await run(repo);

  expect([await fingerprint(repo), await fingerprint(skills)]).toEqual(before);
});
