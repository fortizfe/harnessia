import type { Settings } from '@harnessia/core';

/** Why nothing can be saved, if so: writing over a damaged file would lose its folders. */
export async function refuseDamaged(settings: Settings): Promise<string | undefined> {
  const { isDamaged } = await settings.read();
  return isDamaged
    ? `The configuration of Harnessia is not valid. Fix ${settings.file} first.`
    : undefined;
}
