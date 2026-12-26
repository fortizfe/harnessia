import { access, readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import type { FileChange, Origin, RepositoryState, Version } from './model';
import { publicUrl, repositoryName } from './publicUrl';
import { readActivity } from './readActivity';
import { type GitOptions, runGit, unlessAbsent } from './runGit';

/** Changed files listed for each repository. */
const LISTED = 100;

type RepositoryOrigin = Extract<Origin, { kind: 'repository' }>;

export interface RepositoryReading {
  origin: RepositoryOrigin;
  /** Missing when git cannot tell it. */
  state?: RepositoryState;
  /** Folders whose SKILL.md the repository tracks, asked for or not. */
  tracked: Set<string>;
  /** Last commit of each tracked folder, when git knows it. */
  versions: Map<string, Version>;
  /** Git stopped before giving every version. */
  failed: boolean;
}

export async function findRepositoryRoot(folder: string): Promise<string | undefined> {
  const found = await access(join(folder, '.git')).then(
    () => true,
    () => false,
  );
  if (found) return folder;
  const parent = dirname(folder);
  return parent === folder ? undefined : findRepositoryRoot(parent);
}

/** Reads a repository and its skills, `folders` among them. Rejects if git cannot read it. */
export async function readRepository(
  root: string,
  folders: string[],
): Promise<RepositoryReading> {
  const settings = await readSettings(root);
  const git: GitOptions = { repository: root, config: withoutFilters(settings) };
  const pathOf = (folder: string) => relative(root, folder).replaceAll(sep, '/');

  // Every entry is `mode hash stage<TAB>path`; a mode of 100… is a plain file.
  const files = new Set<string>();
  const listed: string[] = [];
  for (const entry of split(await runGit(['ls-files', '-z', '--stage'], git))) {
    const path = entry.slice(entry.indexOf('\t') + 1);
    files.add(path.normalize());
    const isSkill = basename(path).toLowerCase() === 'skill.md';
    if (isSkill && entry.startsWith('100')) listed.push(resolve(root, dirname(path)));
  }
  // The folders asked for, as they are on disk, and the others the repository tracks.
  const known = new Set(folders.map((folder) => folder.normalize()));
  const tracked = new Set(listed.filter((folder) => !known.has(folder.normalize())));
  for (const folder of folders) {
    const skillFile = [pathOf(folder), await findSkillFile(folder)].filter(Boolean);
    // macOS and git may write the same accent in two ways.
    if (files.has(skillFile.join('/').normalize())) tracked.add(folder);
  }

  const versions = new Map<string, Version>();
  const result: RepositoryReading = {
    origin: describeOrigin(root, settings),
    tracked,
    versions,
    failed: false,
  };

  // Asked once for two uses, and each one deals with its failure.
  const shallow = readShallowCommits(root, git);
  shallow.catch(() => {});

  try {
    result.state = await readState(git);
  } catch {
    result.failed = true;
  }

  if (result.state?.commit) {
    try {
      // Git counts what a shallow clone has, and does not say that some is missing.
      if ((await shallow).size === 0) result.state.activity = await readActivity(git);
    } catch {
      // The rest of what is known of the repository still counts.
    }
  }

  try {
    if (tracked.size === 0 || !(await hasCommits(git))) return result;

    const paths = [...tracked].map((folder) => pathOf(folder) || '.');
    const changes = await readChanges(paths, git);
    const cut = await shallow;

    for (const folder of tracked) {
      const path = pathOf(folder);
      const args = ['rev-list', '-1', '--format=%cI', 'HEAD', '--', path || '.'];
      // A folder deleted from the disk, though still in the index.
      const [header = '', date] = (await runGit(args, git)).split('\n');
      const value = header.replace('commit ', '');
      // The oldest commit of a shallow clone seems to have created every file.
      if (!value || cut.has(value)) continue;
      const prefix = path ? `${path}/`.normalize() : '';
      const modified = changes.some((change) => change.startsWith(prefix));
      versions.set(folder, { value, source: 'commit', date, modified });
    }
  } catch {
    result.failed = true;
  }
  return result;
}

/** macOS and Windows also open `skill.md`, but git only knows the name as written. */
async function findSkillFile(folder: string): Promise<string> {
  const names = await readdir(folder);
  if (names.includes('SKILL.md')) return 'SKILL.md';
  return names.find((name) => name.toLowerCase() === 'skill.md') ?? 'SKILL.md';
}

const split = (output: string) => output.split('\0').filter(Boolean);

/** Remote addresses and the names of the filter settings. */
async function readSettings(
  repository: string,
): Promise<[name: string, value: string][]> {
  const args = ['config', '-z', '--get-regexp', '^(remote\\..*\\.url|filter\\..*)$'];
  const output = await unlessAbsent(runGit(args, { repository }));
  return split(output ?? '').map((entry) => {
    const [name = '', ...value] = entry.split('\n');
    return [name, value.join('\n')];
  });
}

/** Filters are commands that `git status` would run. */
function withoutFilters(settings: [string, string][]): [string, string][] {
  return settings
    .filter(([name]) => name.startsWith('filter.'))
    .map(([name]) => [name, name.endsWith('.required') ? 'false' : '']);
}

function describeOrigin(path: string, settings: [string, string][]): RepositoryOrigin {
  const remotes = new Map<string, string>();
  for (const [name, value] of settings) {
    if (name.startsWith('remote.') && !remotes.has(name)) remotes.set(name, value);
  }
  const only = remotes.size === 1 ? [...remotes.values()][0] : undefined;
  const url = publicUrl(remotes.get('remote.origin.url') ?? only ?? '');
  const name = (url && repositoryName(url)) || basename(path);
  return { kind: 'repository', name, path, ...(url && { url }) };
}

/** Looking at the whole working copy may fail or take too long; the rest does not. */
async function readState(git: GitOptions): Promise<RepositoryState> {
  const head = await unlessAbsent(runGit(['symbolic-ref', '-q', 'HEAD'], git));
  const branch = head?.trimEnd().replace(/^refs\/heads\//, '');
  const state: RepositoryState = { ...(branch && { branch }) };
  if (await hasCommits(git)) {
    const log = ['rev-list', '-1', '--format=%cI%n%s', 'HEAD'];
    const [header = '', date = '', subject = ''] = (await runGit(log, git)).split('\n');
    state.commit = { id: header.replace('commit ', ''), date, subject };
  }
  const status = ['status', '--porcelain', '-z', '--untracked-files=normal'];
  await runGit([...status, '--no-renames', '--ignore-submodules=all'], git).then(
    (output) => {
      const changes = split(output);
      const total = changes.length;
      state.modified = total > 0;
      if (total > 0)
        state.changes = { total, files: changes.slice(0, LISTED).map(describeChange) };
    },
    () => {},
  );
  return state;
}

/** Each entry is two letters, of the index and of the disk, a space and the path. */
function describeChange(entry: string): FileChange {
  const code = entry.slice(0, 2);
  const path = entry.slice(3);
  if (code.includes('U') || code === 'AA' || code === 'DD')
    return { path, status: 'conflicted' };
  if (code.includes('D')) return { path, status: 'deleted' };
  return { path, status: code === '??' || code.includes('A') ? 'new' : 'modified' };
}

async function hasCommits(git: GitOptions): Promise<boolean> {
  return !!(await unlessAbsent(
    runGit(['rev-parse', '--verify', '--quiet', 'HEAD'], git),
  ));
}

async function readChanges(paths: string[], git: GitOptions): Promise<string[]> {
  const args = ['status', '--porcelain', '-z', '--untracked-files=all', '--no-renames'];
  const output = await runGit([...args, '--ignore-submodules=all', '--', ...paths], git);
  // Each entry is two letters of state, a space and the path.
  return split(output).map((entry) => entry.slice(3).normalize());
}

async function readShallowCommits(root: string, git: GitOptions): Promise<Set<string>> {
  const path = (await runGit(['rev-parse', '--git-path', 'shallow'], git)).trimEnd();
  const text = await readFile(resolve(root, path), 'utf8').catch(() => '');
  return new Set(text.split('\n').filter(Boolean));
}
