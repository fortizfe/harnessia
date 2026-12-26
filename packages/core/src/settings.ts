import { mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { writeSafely } from './writeSafely';

/** What Harnessia remembers. */
export interface Saved {
  /** Where to look for projects. Missing until one is added or removed. */
  folders?: string[];
  /** Path of the repository that the others are compared with. */
  base?: string;
}

export type Settings = ReturnType<typeof createSettings>;

/** The configuration file of Harnessia, the only one that is its own. */
export function createSettings(file: string) {
  let saving: Promise<unknown> = Promise.resolve();

  async function read(): Promise<{ saved: Saved; isDamaged: boolean }> {
    try {
      const content = JSON.parse(await readFile(file, 'utf8'));
      const { folders, base } = content;
      const areFolders =
        Array.isArray(folders) && folders.every((path) => typeof path === 'string');
      return {
        saved: {
          ...(areFolders && { folders }),
          ...(typeof base === 'string' && { base }),
        },
        isDamaged:
          !(areFolders || folders === undefined) ||
          !(typeof base === 'string' || base === undefined) ||
          Array.isArray(content),
      };
    } catch (error) {
      const isMissing = (error as NodeJS.ErrnoException).code === 'ENOENT';
      return { saved: {}, isDamaged: !isMissing };
    }
  }

  return {
    file,
    read,
    /** One change at a time, so that none is lost. */
    change<T>(edit: (save: (changes: Saved) => Promise<void>) => Promise<T>): Promise<T> {
      const result = saving.then(() =>
        edit(async (changes) => {
          const { saved } = await read();
          await mkdir(dirname(file), { recursive: true });
          const text = JSON.stringify({ ...saved, ...changes }, null, 2);
          await writeSafely(file, `${text}\n`);
        }),
      );
      saving = result.catch(() => {});
      return result;
    },
  };
}
