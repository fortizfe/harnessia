import { readFile, stat } from 'node:fs/promises';
import { parse } from 'yaml';
import type { Fields } from './readJson';

/** A YAML file of a repository, or undefined if it is not there or is not valid. */
export async function readYaml(file: string): Promise<Fields | undefined> {
  try {
    // A repository may link it to a device that never ends.
    if (!(await stat(file)).isFile()) return undefined;
    const content: unknown = parse(await readFile(file, 'utf8'));
    const isFields =
      typeof content === 'object' && content !== null && !Array.isArray(content);
    return isFields ? (content as Fields) : undefined;
  } catch {
    return undefined;
  }
}
