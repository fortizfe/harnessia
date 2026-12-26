import { execFileSync } from 'node:child_process';
import { lstat, mkdir, readdir, readFile, readlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** Content, modification time and link target of every entry, without following links. */
export async function fingerprint(path: string): Promise<string[]> {
  const stats = await lstat(path);
  const own = `${path} ${stats.mtimeMs}`;
  if (stats.isSymbolicLink()) return [`${own} -> ${await readlink(path)}`];
  if (stats.isFile()) return [`${own} ${await readFile(path, 'latin1')}`];
  const children = await readdir(path);
  const nested = await Promise.all(
    children.sort().map((c) => fingerprint(join(path, c))),
  );
  return [own, ...nested.flat()];
}

export async function writeSkill(dir: string, content = '---\ndescription: d\n---\n') {
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'SKILL.md'), content);
  return dir;
}

/** Plain git, without the protections of `runGit` nor the settings of this machine. */
export function git(dir: string, ...args: string[]): string {
  const env = {
    GIT_COMMITTER_DATE: '2026-01-02T03:04:05Z',
    // A test may set another date.
    ...process.env,
    // Not os.devNull: git cannot open the name that Windows gives it.
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
  };
  const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com'];
  // A commit would leave it working in the background, on what the test looks at.
  const settings = [...identity, '-c', 'maintenance.auto=false'];
  return execFileSync('git', ['-C', dir, ...settings, ...args], {
    encoding: 'utf8',
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

export function commitAll(dir: string): string {
  git(dir, 'add', '--all');
  git(dir, 'commit', '-qm', 'change');
  return git(dir, 'rev-parse', 'HEAD');
}
