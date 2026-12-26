import type { Dirent } from 'node:fs';
import { access, readdir, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Warning } from '@harnessia/core';

const SKIPPED = new Set([
  ...['node_modules', '.git', 'build', 'dist', 'target', '.next', '.dart_tool'],
  ...['Pods', '.venv', 'venv'],
]);
/** Read this many folders at a time: a whole home has tens of thousands. */
const BATCH = 256;

/**
 * Folders with their own `.claude/skills` and git repositories, at any depth and without
 * following links.
 * shortcut: it only looks for `.claude`; share the walk when a second agent needs one.
 */
export async function findProjects(
  folders: string[],
  config: string,
): Promise<{ found: string[]; repositories: string[]; warnings: Warning[] }> {
  const found: string[] = [];
  const repositories: string[] = [];
  const unreadable: string[] = [];
  // Real paths, like those of the search folders.
  const own = await realpath(config).catch(() => config);
  const home = await realpath(homedir()).catch(homedir);
  // Data of other applications, which may even be on a remote disk: only if asked for.
  const skipped = new Set([join(home, 'Library'), join(home, 'AppData')]);
  const seen = new Set([own]);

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
            if (entry.name !== '.claude' || child === own) continue;
            const skills = join(child, 'skills');
            const hasSkills = await access(skills).then(
              () => true,
              () => false,
            );
            if (hasSkills) found.push(path);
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
    found: found.sort(),
    repositories: repositories.sort(),
    warnings: count > 0 ? [{ kind: 'unreadable', paths, message }] : [],
  };
}
