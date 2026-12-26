import { runGit, unlessAbsent } from './runGit';

/**
 * How a folder of a repository was in a commit, against how it is in the current one.
 * `missing` when the commit is not in this clone.
 */
export async function compareFolder(
  repository: string,
  folder: string,
  commit: string,
): Promise<'same' | 'older' | 'other-branch' | 'missing'> {
  if (!/^[0-9a-f]{40,64}$/.test(commit)) return 'missing';
  const git = (...args: string[]) => unlessAbsent(runGit(args, { repository }));
  try {
    const same = await git('diff-tree', '-r', '--quiet', commit, 'HEAD', '--', folder);
    if (same !== undefined) return 'same';
    const older = await git('merge-base', '--is-ancestor', commit, 'HEAD');
    return older === undefined ? 'other-branch' : 'older';
  } catch {
    return 'missing';
  }
}

/** The last commit that changed a folder. */
export async function lastCommit(
  repository: string,
  folder: string,
): Promise<string | undefined> {
  const args = ['log', '-1', '--format=%H', '--', folder];
  const commit = await runGit(args, { repository }).catch(() => '');
  return commit.trimEnd() || undefined;
}
