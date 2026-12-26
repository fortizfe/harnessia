import type { Settings } from '@harnessia/core';
import { refuseDamaged } from './refuseDamaged';

/**
 * Remembers that a repository does not follow the base, or that it does again. Gives the
 * reason when it cannot be saved.
 */
export function excludeProject(
  settings: Settings,
  path: string,
  isExcluded: boolean,
): Promise<string | undefined> {
  return settings.change(async (save) => {
    const problem = await refuseDamaged(settings);
    if (problem) return problem;
    const { excluded = [] } = (await settings.read()).saved;
    const others = excluded.filter((one) => one !== path);
    await save({ excluded: isExcluded ? [...others, path] : others });
    return undefined;
  });
}
