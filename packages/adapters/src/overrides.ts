import { access, constants, mkdir } from 'node:fs/promises';
import { dirname, relative, sep } from 'node:path';
import { isShared, type Override, writeSafely } from '@harnessia/core';
import { isState } from './isState';
import { type LocalSettings, openLocalSettings } from './openLocalSettings';

type Answer = Promise<Override | { problem: string }>;

/** Whether a skill is on for the user in one repository, as `/skills` of Claude Code writes it. */
export const overrides = {
  async read(repository: string, name: string): Answer {
    const settings = await openLocalSettings(repository);
    return 'problem' in settings ? settings : describe(repository, name, settings);
  },

  /** `null` removes the entry. `seen` is that of the content the user has reviewed. */
  async write(repository: string, name: string, value: unknown, seen: unknown): Answer {
    if (value !== null && !isState(value)) return { problem: 'This is not a state.' };
    const settings = await openLocalSettings(repository);
    if ('problem' in settings) return settings;
    if (settings.seen !== seen)
      return { problem: 'The file has changed in the meantime. Review it again.' };

    const { file, fields, overrides, text, mode } = settings;
    const others = Object.entries(overrides).filter(([key]) => key !== name);
    const { skillOverrides, ...rest } = fields;
    const next =
      value !== null
        ? { ...fields, skillOverrides: { ...overrides, [name]: value } }
        : others.length > 0
          ? { ...fields, skillOverrides: Object.fromEntries(others) }
          : rest;
    const indent = /^\{\s*?\n([ \t]+)"/.exec(text ?? '')?.[1] ?? 2;
    try {
      // Replacing a file only needs permission on its folder.
      if (text !== undefined) await access(file, constants.W_OK);
      await mkdir(dirname(file), { recursive: true });
      await writeSafely(file, `${JSON.stringify(next, null, indent)}\n`, mode);
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException;
      return { problem: `${file} cannot be written (${code}).` };
    }
    return this.read(repository, name);
  },
};

async function describe(
  repository: string,
  name: string,
  { file, overrides, seen }: LocalSettings,
): Answer {
  const value = Object.hasOwn(overrides, name) ? overrides[name] : undefined;
  if (value !== undefined && !isState(value))
    return { problem: `${file} has a state that is not valid for this skill.` };
  return {
    file,
    seen,
    ...(value && { value }),
    ...((await isShared(repository, file)) && {
      toIgnore: relative(repository, file).replaceAll(sep, '/'),
    }),
  };
}
