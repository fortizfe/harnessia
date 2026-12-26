import { runGit, unlessAbsent } from './runGit';

/** Whether a commit could take a file of a repository. Not known counts as no. */
export async function isShared(repository: string, file: string): Promise<boolean> {
  try {
    // `check-ignore` fails with the option that `runGit` gives to all.
    const args = ['--no-literal-pathspecs', 'check-ignore', '--quiet', '--', file];
    const ignored = runGit(args, { repository });
    return (await unlessAbsent(ignored)) === undefined;
  } catch {
    return false;
  }
}
