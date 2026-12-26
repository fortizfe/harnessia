import { cp, lstat, mkdir } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { isInside } from './isInside';

/** Copies files and folders of a repository, by paths that are not trusted. */
export async function copyInside(from: string, paths: string[], to: string) {
  for (const path of new Set(paths)) {
    const file = join(from, path);
    // Also skips what is not there. A path may leave the repository and come back.
    if (relative(from, file).startsWith('..') || !(await isInside(file, from))) continue;
    const target = join(to, relative(from, file));
    await mkdir(dirname(target), { recursive: true });
    await cp(file, target, {
      recursive: true,
      // Nothing is read nor written through a link.
      filter: async (source) => !(await lstat(source)).isSymbolicLink(),
    });
  }
}
