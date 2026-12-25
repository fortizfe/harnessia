import { createHash } from 'node:crypto';
import { readdir, readFile, readlink } from 'node:fs/promises';
import { join } from 'node:path';

const IGNORED = new Set(['.git', 'node_modules', '.DS_Store', 'Thumbs.db']);

/**
 * SHA-256 of a folder: for each file, sorted by path, `kind\0path\0length\0content`.
 * Links count by their target and are never followed.
 */
export async function hashFolder(root: string): Promise<string> {
  const found = new Map<string, 'file' | 'link'>();

  async function list(folder: string) {
    for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
      if (IGNORED.has(entry.name)) continue;
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await list(path);
      else if (entry.isSymbolicLink()) found.set(path, 'link');
      else if (entry.isFile()) found.set(path, 'file');
    }
  }
  await list('');

  const hash = createHash('sha256');
  for (const path of [...found.keys()].sort()) {
    const kind = found.get(path);
    const content =
      kind === 'link'
        ? Buffer.from((await readlink(join(root, path))).replaceAll('\\', '/'))
        : await readFile(join(root, path));
    hash.update(`${kind}\0${path}\0${content.length}\0`).update(content);
  }
  return hash.digest('hex');
}
