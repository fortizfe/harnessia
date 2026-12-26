import { runGit } from './runGit';

/** Which of some files, by their path in the repository, have changes to commit. */
export async function findUncommitted(
  repository: string,
  paths: string[],
): Promise<string[]> {
  // All of them: a long list does not fit in a command of Windows.
  const args = ['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames'];
  const output = await runGit([...args, '--ignore-submodules=all'], { repository });
  // Each entry is two letters of state, a space and the path.
  const changed = new Set(output.split('\0').map((entry) => entry.slice(3)));
  return paths.filter((path) => changed.has(path));
}
