import { lstat, readFile, realpath, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { idOf } from '@harnessia/core';
import { isInside } from './isInside';
import type { Fields } from './readJson';

export interface LocalSettings {
  /** Where it really is, inside the repository. */
  file: string;
  fields: Fields;
  overrides: Fields;
  /** Missing when there is no file yet. */
  text?: string;
  mode?: number;
  /** Changes with the content of the file. */
  seen: string;
}

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The settings of Claude Code that are only of the user and of a repository. */
export async function openLocalSettings(
  repository: string,
): Promise<LocalSettings | { problem: string }> {
  const folder = join(repository, '.claude');
  const file = join(folder, 'settings.local.json');
  try {
    for (const path of [folder, file]) {
      const isThere = await lstat(path).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (!isThere) return { file, fields: {}, overrides: {}, seen: idOf('') };
      if (!(await isInside(path, repository)))
        return { problem: `${path} is a link that leads out of the repository.` };
    }
    const real = await realpath(file);
    const info = await stat(real);
    // It could be a device that never ends.
    if (!info.isFile()) return { problem: `${file} is not a file.` };
    const text = await readFile(real, 'utf8');
    const fields = parse(text);
    const overrides = isObject(fields) ? (fields.skillOverrides ?? {}) : undefined;
    if (!isObject(fields) || !isObject(overrides))
      return { problem: `${file} is not valid. Fix it by hand first.` };
    return { file: real, fields, overrides, text, mode: info.mode, seen: idOf(text) };
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    return { problem: `${file} cannot be read (${code}).` };
  }
}

/** The error is not kept: it quotes the content. */
function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
