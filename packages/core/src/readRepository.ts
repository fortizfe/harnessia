import { access, readdir, readFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import type { Origin, Version } from './model';
import { publicUrl, repositoryName } from './publicUrl';
import { type GitOptions, runGit } from './runGit';

export interface Repository {
  origin: Origin;
  /** Folders whose SKILL.md the repository tracks. */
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

/** Reads what a repository says about the skills in `folders`. Rejects if git cannot read it. */
export async function readRepository(
  root: string,
  folders: string[],
): Promise<Repository> {
  const settings = await readSettings(root);
  const git: GitOptions = { repository: root, config: withoutFilters(settings) };
  const pathOf = (folder: string) => relative(root, folder).replaceAll(sep, '/');
  const skillFiles = new Map<string, string>();
  for (const folder of folders) {
    const path = [pathOf(folder), await findSkillFile(folder)].filter(Boolean).join('/');
    skillFiles.set(folder, path);
  }

  // shortcut: every path goes in one command, split it if a repository has several hundred skills.
  const index = split(
    await runGit(['ls-files', '-z', '--', ...skillFiles.values()], git),
  );
  const files = new Set(index.map((path) => path.normalize()));
  // macOS and git may write the same accent in two ways.
  const tracked = new Set(
    folders.filter((folder) => files.has(skillFiles.get(folder)?.normalize() ?? '')),
  );
  const versions = new Map<string, Version>();
  const result = {
    origin: describeOrigin(root, settings),
    tracked,
    versions,
    failed: false,
  };

  try {
    if (tracked.size === 0 || !(await hasCommits(git))) return result;

    const paths = [...tracked].map((folder) => pathOf(folder) || '.');
    const changes = await readChanges(paths, git);
    const cut = await readShallowCommits(root, git);

    for (const folder of tracked) {
      const path = pathOf(folder);
      const args = ['rev-list', '-1', '--format=%cI', 'HEAD', '--', path || '.'];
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

function describeOrigin(path: string, settings: [string, string][]): Origin {
  const remotes = new Map<string, string>();
  for (const [name, value] of settings) {
    if (name.startsWith('remote.') && !remotes.has(name)) remotes.set(name, value);
  }
  const only = remotes.size === 1 ? [...remotes.values()][0] : undefined;
  const url = publicUrl(remotes.get('remote.origin.url') ?? only ?? '');
  const name = (url && repositoryName(url)) || basename(path);
  return { kind: 'repository', name, path, ...(url && { url }) };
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

/** Git exits with 1 when what it was asked for does not exist. */
async function unlessAbsent(output: Promise<string>): Promise<string | undefined> {
  try {
    return await output;
  } catch (error) {
    if ((error as { code?: unknown }).code === 1) return undefined;
    throw error;
  }
}
