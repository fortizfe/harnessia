import { runGit, unlessAbsent } from './runGit';

/** The address and branch the current one is compared with, or why there is none. */
export async function repositoryRemote(
  root: string,
): Promise<{ url: string; ref: string } | { reason: string }> {
  const git = { repository: root };
  const head = await unlessAbsent(runGit(['symbolic-ref', '-q', 'HEAD'], git));
  const current = head?.trimEnd();
  if (!current?.startsWith('refs/heads/')) return { reason: 'No branch is checked out.' };
  const commit = runGit(['rev-parse', '--verify', '--quiet', 'HEAD'], git);
  if (!(await unlessAbsent(commit))) return { reason: 'There are no commits yet.' };

  const names = '^(remote\\..*\\.url|branch\\..*\\.(remote|merge))$';
  const output = await unlessAbsent(runGit(['config', '-z', '--get-regexp', names], git));
  const settings = new Map<string, string>();
  const remotes = new Map<string, string>();
  for (const entry of (output ?? '').split('\0').filter(Boolean)) {
    const [name = '', ...rest] = entry.split('\n');
    const value = rest.join('\n');
    const remote = /^remote\.(.*)\.url$/.exec(name)?.[1];
    if (remote === undefined) settings.set(name, value);
    else if (!remotes.has(remote)) remotes.set(remote, value);
  }

  const branch = current.slice('refs/heads/'.length);
  const upstream = remotes.get(settings.get(`branch.${branch}.remote`) ?? '');
  const merge = upstream && settings.get(`branch.${branch}.merge`);
  if (upstream && merge) return { url: upstream, ref: merge };

  const only = remotes.size === 1 ? [...remotes.values()][0] : undefined;
  const url = remotes.get('origin') ?? only;
  if (url) return { url, ref: current };
  const reason = remotes.size
    ? 'This branch has no remote to compare with.'
    : 'This repository has no remote.';
  return { reason };
}
