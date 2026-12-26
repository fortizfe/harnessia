import { relative, sep } from 'node:path';
import { publicUrl } from './publicUrl';
import { repositoryRemote } from './repositoryRemote';
import { runGit } from './runGit';

/** Where anybody can get a folder. */
export interface Published {
  url: string;
  /** Inside the repository; empty when it is the repository itself. */
  path: string;
  /** Missing when it is not known: then it is the last one. */
  commit?: string;
}

/** The commit of a folder of a repository that is also in its remote. No network. */
export async function findPublished(
  root: string,
  folder: string,
): Promise<Published | { reason: string }> {
  const git = (...args: string[]) => runGit(args, { repository: root });
  try {
    const remote = await repositoryRemote(root);
    if ('reason' in remote) return remote;
    const url = publicUrl(remote.url);
    if (!url) return { reason: 'The address of its remote is not valid.' };
    if (await git('status', '--porcelain', '--', folder))
      return { reason: 'It has changes that are not committed.' };
    const commit = (await git('log', '-1', '--format=%H', '--', folder)).trimEnd();
    if (!commit) return { reason: 'It is not committed.' };
    // As of the last fetch or push.
    if (!(await git('branch', '--remotes', '--contains', commit)))
      return { reason: 'Its last commit is not pushed.' };
    return { url, commit, path: relative(root, folder).replaceAll(sep, '/') };
  } catch {
    return { reason: 'Git could not read its repository.' };
  }
}
