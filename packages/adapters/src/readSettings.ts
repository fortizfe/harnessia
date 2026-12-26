import type { HookSet } from '@harnessia/core';
import { countHooks } from './countHooks';
import { readConfig } from './readConfig';
import { asFields, type Fields } from './readJson';

/** All we take from a settings file: the rest, such as `env`, may hold secrets. */
export interface Settings {
  file: string;
  isDamaged: boolean;
  skillOverrides: Fields;
  enabledPlugins: Fields;
  hooks: HookSet[];
}

export async function readSettings(file: string): Promise<Settings> {
  const { fields, isDamaged } = await readConfig(file);
  return {
    file,
    isDamaged,
    skillOverrides: asFields(fields.skillOverrides),
    enabledPlugins: asFields(fields.enabledPlugins),
    hooks: countHooks(fields.hooks, file),
  };
}
