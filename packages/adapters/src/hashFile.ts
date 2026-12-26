import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

/** Changes with the content of a file. One that cannot be read has none. */
export const hashFile = (file: string): Promise<string> =>
  readFile(file).then(
    (content) => createHash('sha256').update(content).digest('hex'),
    (error: NodeJS.ErrnoException) => error.code ?? 'unknown',
  );
