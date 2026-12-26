import type { Dirent } from 'node:fs';
import { access, readdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Warning } from '@harnessia/core';
import { claudeFolder } from './claudeFolder';

const SKIPPED = new Set([
  ...['node_modules', '.git', 'build', 'dist', 'target', '.next', '.dart_tool'],
  ...['Pods', '.venv', 'venv'],
]);
/** Read this many folders at a time: a whole home has tens of thousands. */
const BATCH = 256;

/** Where an agent keeps the skills of a project. */
const AGENT_FOLDERS = ['.agents', '.claude', '.codex', '.cursor', '.gemini', '.github'];

export interface Projects {
  /** Projects that have skills in a folder such as `.claude`. */
  found: { project: string; folder: string }[];
  repositories: string[];
  warnings: Warning[];
}

const walks = new WeakMap<string[], Promise<Projects>>();

/** The same list of folders, as each scan has, is only gone through once. */
export function findProjects(folders: string[]): Promise<Projects> {
  const walk = walks.get(folders) ?? walkFolders(folders);
  walks.set(folders, walk);
  return walk;
}

/** At any depth and without following links. */
async function walkFolders(folders: string[]): Promise<Projects> {
  const found: Projects['found'] = [];
  const repositories: string[] = [];
  const unreadable: string[] = [];
  // Real paths, like those of the search folders.
  const home = await realpath(homedir()).catch(homedir);
  // The agents' own folders hold copies and plugins, not projects.
  const owned = [
    claudeFolder(),
    ...['.agents', '.codex', '.copilot', '.cursor', '.gemini'].map((n) => join(home, n)),
  ];
  // Data of other applications, which may even be on a remote disk: only if asked for.
  const skipped = new Set([join(home, 'Library'), join(home, 'AppData')]);
  const seen = new Set(
    await Promise.all(owned.map((path) => realpath(path).catch(() => path))),
  );
  const own = new Set(seen);

  let level = folders;
  while (level.length > 0) {
    const next: string[] = [];
    const fresh = level.filter((path) => !seen.has(path) && seen.add(path));
    for (let i = 0; i < fresh.length; i += BATCH) {
      await Promise.all(
        fresh.slice(i, i + BATCH).map(async (path) => {
          let entries: Dirent[];
          try {
            entries = await readdir(path, { withFileTypes: true });
          } catch (error) {
            // A folder deleted while we look is not a problem.
            if ((error as NodeJS.ErrnoException).code !== 'ENOENT') unreadable.push(path);
            return;
          }
          for (const entry of entries) {
            // A folder, or a file in worktrees and submodules.
            if (entry.name === '.git' && !entry.isSymbolicLink()) repositories.push(path);
            if (!entry.isDirectory() || SKIPPED.has(entry.name)) continue;
            const child = join(path, entry.name);
            if (skipped.has(child)) continue;
            next.push(child);
            if (!AGENT_FOLDERS.includes(entry.name) || own.has(child)) continue;
            const skills = join(child, 'skills');
            const hasSkills = await access(skills).then(
              () => true,
              () => false,
            );
            if (hasSkills) found.push({ project: path, folder: entry.name });
          }
        }),
      );
    }
    level = next;
  }

  const count = unreadable.length;
  const message = `Folders that could not be read while looking for projects: ${count}`;
  // The first ones are enough to recognise the place: there may be thousands.
  const paths = unreadable.sort().slice(0, 3);
  return {
    found: found.sort(
      (a, b) => compare(a.project, b.project) || compare(a.folder, b.folder),
    ),
    repositories: repositories.sort(),
    warnings: count > 0 ? [{ kind: 'unreadable', paths, message }] : [],
  };
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
