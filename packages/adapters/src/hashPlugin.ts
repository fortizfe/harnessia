import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

/** The hash that APM writes down for a plugin, or undefined if it cannot be read. */
export async function hashPlugin(folder: string): Promise<string | undefined> {
  try {
    const files: string[] = [];
    for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
      const path = relative(folder, join(entry.parentPath, entry.name));
      if (path.split(sep).includes('.git') || entry.isDirectory()) continue;
      // APM installs no links: somebody has put it there.
      if (!entry.isFile()) return undefined;
      files.push(path.replaceAll(sep, '/'));
    }
    const hash = createHash('sha256');
    for (const path of files.sort()) {
      const content = await readFile(join(folder, path));
      hash.update(`${path}\0`).update(createHash('sha256').update(content).digest());
    }
    return `sha256:${hash.digest('hex')}`;
  } catch {
    return undefined;
  }
}
