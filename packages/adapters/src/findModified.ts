import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { inBatches } from './inBatches';
import { isInside } from './isInside';

/** Files that are not as APM left them, or are gone. The list is not trusted. */
export async function findModified(
  root: string,
  files: [path: string, hash: string][],
): Promise<string[]> {
  const found = await inBatches(files, async ([path, hash]) => {
    const file = join(root, path);
    try {
      // Nothing out of the repository is read, not even through a link.
      if (!(await isInside(file, root)) || !(await stat(file)).isFile()) return path;
      const content = await readFile(file);
      if (hash === hashOf(content)) return [];
      // Git may write other line endings on Windows. APM takes them as the same too.
      return hash === hashOf(content.toString('latin1').replaceAll('\r\n', '\n'))
        ? []
        : path;
    } catch {
      return path;
    }
  });
  return found.flat();
}

const hashOf = (content: Buffer | string) =>
  `sha256:${createHash('sha256')
    .update(typeof content === 'string' ? Buffer.from(content, 'latin1') : content)
    .digest('hex')}`;
