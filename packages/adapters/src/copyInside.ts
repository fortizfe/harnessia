import { copyFile, lstat, mkdir } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { isInside } from './isInside';

/** Copies files of a repository, by paths that are not trusted. Skips all the rest. */
export async function copyInside(from: string, paths: string[], to: string) {
  for (const path of new Set(paths)) {
    const file = join(from, path);
    const target = relative(from, file);
    // Also skips what is not there. A path may leave the repository and come back.
    if (target.startsWith('..') || !(await isInside(file, from))) continue;
    // Not a link, nor a folder that could be the whole repository.
    if (!(await lstat(file)).isFile()) continue;
    await mkdir(dirname(join(to, target)), { recursive: true });
    await copyFile(file, join(to, target));
  }
}
