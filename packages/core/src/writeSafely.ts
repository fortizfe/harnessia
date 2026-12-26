import { randomUUID } from 'node:crypto';
import { rename, rm, writeFile } from 'node:fs/promises';

/** Renaming replaces the file at once: a crash never leaves half of it. */
export async function writeSafely(file: string, text: string, mode = 0o600) {
  // It has to be new: something with its name could be a link to another place.
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, text, { mode, flag: 'wx' });
    await rename(temporary, file);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}
