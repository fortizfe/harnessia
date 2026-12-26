import { readFile, stat } from 'node:fs/promises';
import { asFields, type Fields } from './readJson';

/** A JSON file that may not exist. Its error is not kept: it quotes the content. */
export async function readConfig(
  file: string,
): Promise<{ fields: Fields; isDamaged: boolean }> {
  try {
    // A repository may link it to a device that never ends.
    if (!(await stat(file)).isFile()) return { fields: {}, isDamaged: true };
    return {
      fields: asFields(JSON.parse(await readFile(file, 'utf8'))),
      isDamaged: false,
    };
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    return { fields: {}, isDamaged: code !== 'ENOENT' && code !== 'ENOTDIR' };
  }
}
