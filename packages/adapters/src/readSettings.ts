import { readFile } from 'node:fs/promises';
import { asFields, type Fields } from './readJson';

/** The only keys we take from a settings file: the others may hold secrets. */
export interface Settings {
  file: string;
  isDamaged: boolean;
  skillOverrides: Fields;
  enabledPlugins: Fields;
}

export async function readSettings(file: string): Promise<Settings> {
  let fields: Fields = {};
  let isDamaged = false;
  try {
    fields = asFields(JSON.parse(await readFile(file, 'utf8')));
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    isDamaged = code !== 'ENOENT' && code !== 'ENOTDIR';
  }
  return {
    file,
    isDamaged,
    skillOverrides: asFields(fields.skillOverrides),
    enabledPlugins: asFields(fields.enabledPlugins),
  };
}
