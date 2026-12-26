import { isAbsolute, relative, resolve, sep } from 'node:path';

/** Whether a path is a folder or something in it, without looking at the disk. */
export function isInside(path: string, folder: string): boolean {
  const way = relative(folder, resolve(path));
  return way !== '..' && !way.startsWith(`..${sep}`) && !isAbsolute(way);
}
