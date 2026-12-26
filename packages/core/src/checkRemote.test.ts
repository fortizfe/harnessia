import {
  chmod,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkRemote } from './checkRemote';
import { commitAll, fingerprint, git } from './testing';

let base: string;
let server: string;
let repo: string;
let home: string;

const slashed = (path: string) => path.replaceAll('\\', '/');

/** The user's own `ssh`: it runs on this machine what would run on the server. */
async function useSsh(script: string) {
  const file = join(base, 'ssh.sh');
  await writeFile(file, `${script}\n`);
  await chmod(file, 0o755);
  await writeFile(
    join(home, '.gitconfig'),
    `[core]\n  sshCommand = sh "${slashed(file)}"\n`,
  );
}

const answer = 'for last; do :; done\nexec sh -c "$last"';

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-remote-')));
  home = base;
  vi.stubEnv('HOME', home);
  vi.stubEnv('USERPROFILE', home);
  vi.stubEnv('XDG_CONFIG_HOME', home);
  await useSsh(answer);
  server = join(base, 'server.git');
  repo = join(base, 'repo');
  git(base, 'init', '-q', '--bare', '-b', 'main', 'server.git');
  git(base, 'init', '-q', '-b', 'main', 'repo');
  await writeFile(join(repo, 'a'), 'one');
  commitAll(repo);
  git(repo, 'push', '-q', server, 'main');
  git(repo, 'remote', 'add', 'origin', `host:${slashed(server)}`);
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(base, { recursive: true, force: true });
});

/** A commit on the server that the repository does not have yet. */
async function pushElsewhere() {
  const other = join(base, 'other');
  git(base, 'clone', '-q', server, 'other');
  await writeFile(join(other, 'b'), 'two');
  commitAll(other);
  git(other, 'push', '-q', 'origin', 'main');
}

const status = async () => (await checkRemote(repo)).status;

describe('checkRemote', () => {
  it('is up to date, also with commits of its own, and writes nothing', async () => {
    const before = await fingerprint(join(repo, '.git'));

    const result = await checkRemote(repo);

    expect(result).toEqual({ status: 'up-to-date', checkedAt: expect.any(String) });
    expect(await fingerprint(join(repo, '.git'))).toEqual(before);

    await writeFile(join(repo, 'a'), 'mine');
    commitAll(repo);
    expect(await status()).toBe('up-to-date');
  });

  it('sees updates, fetched or not', async () => {
    await pushElsewhere();
    expect(await status()).toBe('updates');

    git(repo, 'fetch', '-q', server, 'main');
    expect(await status()).toBe('updates');
  });

  it('compares with the upstream branch, then the only remote', async () => {
    git(repo, 'push', '-q', server, 'main:stable');
    git(repo, 'config', 'branch.main.remote', 'origin');
    git(repo, 'config', 'branch.main.merge', 'refs/heads/stable');
    await pushElsewhere();
    expect(await status()).toBe('up-to-date');

    git(repo, 'config', '--unset', 'branch.main.remote');
    git(repo, 'remote', 'rename', 'origin', 'mine');
    expect(await status()).toBe('updates');
  });

  it.each([
    ['there is no remote', ['remote', 'remove', 'origin'], 'no remote'],
    ['no branch is checked out', ['checkout', '-q', '--detach'], 'No branch'],
    ['there are no commits', ['checkout', '-q', '--orphan', 'new'], 'no commits'],
    ['the branch is not there', ['checkout', '-qb', 'topic'], 'no branch “topic”'],
  ])('cannot compare when %s', async (_, command, reason) => {
    git(repo, ...command);

    expect(await checkRemote(repo)).toMatchObject({
      status: 'not-comparable',
      reason: expect.stringContaining(reason),
    });
  });

  it.each([
    'ext::sh -c touch% ran-ext',
    'file:///tmp/x',
    '/tmp/x',
    'http://example.invalid/x',
    'git://example.invalid/x',
  ])('never contacts %s', async (url) => {
    git(repo, 'remote', 'set-url', 'origin', url);

    expect(await checkRemote(repo)).toMatchObject({
      status: 'not-comparable',
      reason: 'Only https and ssh remotes can be checked.',
    });
  });

  it('says it is not reachable, without repeating what git said', async () => {
    await useSsh('echo "secret-token denied" >&2; exit 255');

    const result = await checkRemote(repo);

    expect(result).toMatchObject({ status: 'unreachable' });
    expect(result.reason).toContain('could not connect');
    expect(result.reason).not.toContain('secret');
  });

  it('gives up on a server that never answers', async () => {
    await useSsh('exec sleep 5');

    expect(await checkRemote(repo, 300)).toMatchObject({
      status: 'unreachable',
      reason: 'The remote did not answer in time.',
    });
  });

  it('never lets ssh ask for anything', async () => {
    const log = slashed(join(base, 'args'));
    await useSsh(`echo "$@" >> "${log}"\n${answer}`);

    await checkRemote(repo);

    expect(await readFile(log, 'utf8')).toContain('-o BatchMode=yes');
  });

  /** An `ssh` named by the environment, with no setting of git. */
  async function useGitSsh(name: string) {
    await rm(join(home, '.gitconfig'));
    const file = join(base, name);
    const log = slashed(join(base, 'args'));
    await writeFile(file, `#!/bin/sh\necho "$@" >> "${log}"\n${answer}\n`);
    await chmod(file, 0o755);
    vi.stubEnv('GIT_SSH', slashed(file));
    return async () => (await readFile(join(base, 'args'), 'utf8')).split('\n');
  }

  it('uses the ssh program of GIT_SSH', async () => {
    const calls = await useGitSsh('my-ssh');

    expect(await status()).toBe('up-to-date');
    expect(await calls()).toContainEqual(expect.stringContaining('-o BatchMode=yes'));
  });

  it('tells plink not to ask in its own words', async () => {
    const calls = await useGitSsh('plink');

    expect(await status()).toBe('up-to-date');
    expect(await calls()).toContainEqual(expect.stringMatching(/^-batch /));
    expect(await calls()).not.toContainEqual(expect.stringContaining('BatchMode'));
  });

  it('checks an IPv6 address, which also has two colons', async () => {
    git(repo, 'remote', 'set-url', 'origin', `ssh://git@[::1]${slashed(server)}`);

    expect(await status()).not.toBe('not-comparable');
  });

  it('runs no command chosen by the repository', async () => {
    const trap = (name: string) => `touch "${slashed(join(base, `ran-${name}`))}"`;
    git(repo, 'config', 'core.sshCommand', `${trap('ssh')}; false`);
    git(repo, 'config', 'credential.helper', `!${trap('credential')}`);
    git(repo, 'config', 'core.askPass', join(base, 'ask'));
    // `% ` is how `ext::` writes a space inside one argument. The last space keeps the rest of
    // the original address apart.
    const rewrite = `url.ext::sh -c touch% ${slashed(join(base, 'ran-rewrite'))} .insteadOf`;
    git(repo, 'config', rewrite, 'host:');
    git(repo, 'config', 'remote.origin.uploadpack', `${trap('pack')}; git-upload-pack`);

    expect(await status()).toBe('up-to-date');
    const marks = async () =>
      (await readdir(base)).filter((name) => name.startsWith('ran-'));
    expect(await marks()).toEqual([]);

    // Controls: run inside the repository, git does obey it.
    const inside = (...options: string[]) =>
      expect(() => git(repo, ...options, 'ls-remote', 'origin')).toThrow();
    inside('-c', 'protocol.ext.allow=always');
    expect(await marks()).toEqual(['ran-rewrite']);
    git(repo, 'config', '--unset', rewrite);
    inside();
    expect(await marks()).toContain('ran-ssh');
  });
});
