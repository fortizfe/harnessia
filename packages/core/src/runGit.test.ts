import { chmod, copyFile, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findGitProblem, runGit } from './runGit';

let bin: string;

beforeEach(async () => {
  bin = await mkdtemp(join(tmpdir(), 'harnessia-bin-'));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(bin, { recursive: true, force: true });
});

async function fakeGit(script: string) {
  await writeFile(join(bin, 'git'), `#!/bin/sh\n${script}\n`);
  await chmod(join(bin, 'git'), 0o755);
  vi.stubEnv('PATH', `${bin}:/bin:/usr/bin`);
}

describe('runGit', () => {
  it('finds no problem in a normal git', async () => {
    expect(await findGitProblem()).toBeUndefined();
  });

  it('says when git is not installed', async () => {
    vi.stubEnv('PATH', bin);

    expect(await findGitProblem()).toContain('not installed');
  });

  it('ignores the git variables of the calling process', async () => {
    vi.stubEnv('GIT_DIR', join(bin, 'nowhere'));
    vi.stubEnv('GIT_CONFIG_COUNT', '1');
    vi.stubEnv('GIT_CONFIG_KEY_0', 'harnessia.test');
    vi.stubEnv('GIT_CONFIG_VALUE_0', 'leaked');

    expect(await runGit(['config', '--list'])).not.toContain('leaked');
  });

  it('never runs a git from the current folder', async () => {
    // Another program under that name: its answer is not a version of git. A small one,
    // as copying Node itself takes seconds on a busy disk.
    await (process.platform === 'win32'
      ? copyFile(`${process.env.SystemRoot}\\System32\\where.exe`, join(bin, 'git.exe'))
      : copyFile('/bin/echo', join(bin, 'git')));
    const before = process.cwd();
    process.chdir(bin);
    try {
      expect(await runGit(['--version'])).toContain('git version');
    } finally {
      process.chdir(before);
    }
  });

  // A fake `git` needs a shell script, which Windows cannot run as a program.
  describe.skipIf(process.platform === 'win32')('with another git', () => {
    it.each(['2.30.9', '1.9.0'])('asks for a newer git than %s', async (version) => {
      await fakeGit(`echo "git version ${version}"`);

      expect(await findGitProblem()).toContain('2.31');
    });

    it.each(['2.31.0', '3.0.1'])('accepts git %s', async (version) => {
      await fakeGit(`echo "git version ${version}.windows.1"`);

      expect(await findGitProblem()).toBeUndefined();
    });

    it('passes the certificates of the user on only to reach a remote', async () => {
      await fakeGit('echo "ca=$GIT_SSL_CAINFO"');
      vi.stubEnv('GIT_SSL_CAINFO', '/my/ca.pem');

      expect(await runGit(['x'], { network: true })).toContain('ca=/my/ca.pem');
      expect(await runGit(['x'])).not.toContain('/my/ca.pem');
    });

    it('says when git does not work', async () => {
      await fakeGit('exit 1');

      expect(await findGitProblem()).toContain('does not work');
    });

    it('stops a git that never answers', async () => {
      await fakeGit('exec sleep 30');

      await expect(runGit(['status'], { timeout: 100 })).rejects.toThrow();
    });
  });
});
