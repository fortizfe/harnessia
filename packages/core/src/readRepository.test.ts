import { execFileSync } from 'node:child_process';
import {
  appendFile,
  mkdir,
  mkdtemp,
  readdir,
  realpath,
  rename,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findRepositoryRoot, readRepository } from './readRepository';
import { commitAll, fingerprint, git, writeSkill } from './testing';

let base: string;
let repo: string;
let one: string;
let two: string;

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-repo-')));
  repo = join(base, 'repo');
  one = await writeSkill(join(repo, 'skills', 'one'));
  two = await writeSkill(join(repo, 'skills', 'two'));
  git(base, 'init', '-q', 'repo');
});

afterEach(() => rm(base, { recursive: true, force: true }));

const versionOf = async (folder: string) =>
  (await readRepository(repo, [one, two])).versions.get(folder);

describe('findRepositoryRoot', () => {
  it('finds the closest repository above a folder', async () => {
    expect(await findRepositoryRoot(one)).toBe(repo);
    git(one, 'init', '-q');
    expect(await findRepositoryRoot(one)).toBe(one);
    expect(await findRepositoryRoot(base)).toBeUndefined();
  });
});

describe('readRepository', () => {
  it('gives the last commit that touched each skill', async () => {
    const first = commitAll(repo);
    await writeFile(join(two, 'extra.md'), 'x');
    const second = commitAll(repo);

    const { versions, failed } = await readRepository(repo, [one, two]);

    expect(failed).toBe(false);
    expect(versions.get(one)).toEqual({
      value: first,
      source: 'commit',
      date: expect.stringMatching(/^2026-01-02T/),
      modified: false,
    });
    expect(versions.get(two)?.value).toBe(second);
  });

  it('names the repository after its remote, without credentials', async () => {
    git(repo, 'remote', 'add', 'other', 'https://github.com/other/repo.git');
    git(repo, 'remote', 'add', 'origin', 'https://u:secret@github.com/you/repo.git');

    expect((await readRepository(repo, [one])).origin).toEqual({
      kind: 'repository',
      name: 'you/repo',
      path: repo,
      url: 'https://github.com/you/repo.git',
    });
  });

  it('uses the only remote, but does not choose between several', async () => {
    git(repo, 'remote', 'add', 'fork.x', 'git@github.com:you/fork.git');
    expect((await readRepository(repo, [one])).origin).toMatchObject({
      name: 'you/fork',
    });

    git(repo, 'remote', 'add', 'upstream', 'git@github.com:they/repo.git');
    expect((await readRepository(repo, [one])).origin).toEqual({
      kind: 'repository',
      name: basename(repo),
      path: repo,
    });
  });

  it('tells apart the skills the repository does not track', async () => {
    git(repo, 'add', 'skills/one');
    git(repo, 'commit', '-qm', 'one');

    const { tracked, versions } = await readRepository(repo, [one, two]);

    expect([...tracked]).toEqual([one]);
    expect(versions.has(two)).toBe(false);
  });

  it('recognises a skill.md written in small letters', async () => {
    await rename(join(one, 'SKILL.md'), join(one, 'skill.md'));
    const commit = commitAll(repo);

    expect(await versionOf(one)).toMatchObject({ value: commit });
  });

  it('has no version before the first commit', async () => {
    git(repo, 'add', '--all');

    const { tracked, versions, failed } = await readRepository(repo, [one]);

    expect([tracked.has(one), versions.size, failed]).toEqual([true, 0, false]);
  });

  it('works when the skill is the whole repository', async () => {
    git(one, 'init', '-q');
    const commit = commitAll(one);

    const { versions } = await readRepository(one, [one]);

    expect(versions.get(one)).toMatchObject({ value: commit, modified: false });
  });

  it('marks as modified only the skill that changed', async () => {
    await writeFile(join(repo, '.gitignore'), '*.log\n');
    commitAll(repo);
    await writeFile(join(one, 'ignored.log'), 'x');
    expect(await versionOf(one)).toMatchObject({ modified: false });

    await writeFile(join(one, 'new.md'), 'x');
    expect(await versionOf(one)).toMatchObject({ modified: true });
    expect(await versionOf(two)).toMatchObject({ modified: false });

    await writeFile(join(two, 'SKILL.md'), 'changed');
    expect(await versionOf(two)).toMatchObject({ modified: true });
  });

  it('treats unusual folder names as names, not as patterns', async () => {
    const odd = await writeSkill(join(repo, 'skills', '[ot]ne'));
    commitAll(repo);
    await writeFile(join(one, 'new.md'), 'x');

    const { versions } = await readRepository(repo, [odd]);

    expect(versions.get(odd)).toMatchObject({ modified: false });
  });

  it('gives no commit where a shallow clone was cut', async () => {
    commitAll(repo);
    await writeFile(join(two, 'extra.md'), 'x');
    const last = commitAll(repo);
    git(base, 'clone', '-q', '--depth=1', pathToFileURL(repo).href, 'shallow');
    const shallow = join(base, 'shallow');
    const folder = join(shallow, 'skills', 'one');

    // Git itself would answer with the last commit, which never touched the skill.
    expect(git(shallow, 'rev-list', '-1', 'HEAD', '--', 'skills/one')).toBe(last);
    const { tracked, versions, failed } = await readRepository(shallow, [folder]);
    expect([tracked.has(folder), versions.size, failed]).toEqual([true, 0, false]);
  });

  it('rejects a folder that only looks like a repository', async () => {
    const fake = join(base, 'fake');
    await mkdir(join(fake, '.git'), { recursive: true });

    await expect(readRepository(fake, [fake])).rejects.toThrow();
  });
});

// A fake `git` needs a shell script, which Windows cannot run as a program.
describe.skipIf(process.platform === 'win32')('when `git status` fails', () => {
  it('keeps the versions, the branch and the commit', async () => {
    const id = commitAll(repo);
    const real = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' });
    const bin = join(base, 'bin');
    await mkdir(bin);
    // Only the look at the whole working copy fails, as a slow one would.
    await writeFile(
      join(bin, 'git'),
      `#!/bin/sh\ncase "$*" in *--untracked-files=normal*) exit 128;; esac\nexec ${real.trim()} "$@"\n`,
      { mode: 0o755 },
    );
    vi.stubEnv('PATH', `${bin}:${process.env.PATH}`);

    const { state, versions, failed } = await readRepository(repo, [one]);

    expect(state).toMatchObject({ branch: expect.any(String), commit: { id } });
    expect(state).not.toHaveProperty('modified');
    expect(versions.get(one)).toMatchObject({ value: id, source: 'commit' });
    expect(failed).toBe(false);
    vi.unstubAllEnvs();
  });
});

describe('a hostile repository', () => {
  const marks = async () =>
    (await readdir(base)).filter((name) => name.startsWith('ran-'));
  const trap = (name: string) =>
    `touch "${join(base, `ran-${name}`).replaceAll('\\', '/')}"`;

  async function setTraps() {
    await writeFile(join(repo, '.gitattributes'), '*.md filter=a=b\n');
    commitAll(repo);
    const hooks = join(base, 'hooks').replaceAll('\\', '/');
    await mkdir(hooks);
    for (const hook of ['post-index-change', 'reference-transaction']) {
      await writeFile(join(hooks, hook), `#!/bin/sh\n${trap(hook)}\n`, { mode: 0o755 });
    }
    const quote = (text: string) => `"${text.replaceAll('"', '\\"')}"`;
    await appendFile(
      join(repo, '.git', 'config'),
      `[filter "a=b"]
  clean = ${quote(`${trap('clean')}; cat`)}
  required = true
[core]
  fsmonitor = ${quote(trap('fsmonitor'))}
  hooksPath = ${hooks}
  pager = ${quote(trap('pager'))}
[log]
  showSignature = true
[status]
  submoduleSummary = true
`,
    );
    // Same content with another date: git has to look inside, through the filter.
    await utimes(join(one, 'SKILL.md'), 1, 1);
  }

  it('runs none of its commands and changes nothing', async () => {
    await setTraps();
    const before = await fingerprint(repo);

    const { versions, failed } = await readRepository(repo, [one, two]);

    expect(await marks()).toEqual([]);
    expect(await fingerprint(repo)).toEqual(before);
    expect(failed).toBe(false);
    expect(versions.get(one)).toMatchObject({ source: 'commit', modified: false });

    // Control: without the protections, the traps do go off.
    git(repo, 'status');
    expect(await marks()).toEqual(expect.arrayContaining(['ran-clean', 'ran-fsmonitor']));
  });

  it('never downloads what a partial clone left out', async () => {
    commitAll(repo);
    await writeFile(join(two, 'extra.md'), 'x');
    commitAll(repo);
    git(repo, 'config', 'uploadpack.allowFilter', 'true');
    const url = pathToFileURL(repo).href;
    git(base, 'clone', '-q', '--filter=tree:0', url, 'partial');
    const partial = join(base, 'partial');
    git(
      partial,
      'config',
      'remote.origin.uploadpack',
      `${trap('fetch')}; git-upload-pack`,
    );
    const folder = join(partial, 'skills', 'one');
    const before = await fingerprint(join(partial, '.git'));

    const { tracked, versions, failed } = await readRepository(partial, [folder]);

    expect(await marks()).toEqual([]);
    expect(await fingerprint(join(partial, '.git'))).toEqual(before);
    expect([tracked.has(folder), versions.size, failed]).toEqual([true, 0, true]);

    // Control: without the protections, git goes to the remote on its own.
    git(partial, 'rev-list', '-1', 'HEAD', '--', 'skills/one');
    expect(await marks()).toEqual(['ran-fetch']);
    // Over twenty real processes, which Windows takes seconds to start.
  }, 20_000);
});
