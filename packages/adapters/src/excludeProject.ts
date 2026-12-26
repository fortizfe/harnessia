import type { Settings } from '@harnessia/core';

/** Remembers that a repository does not follow the base, or that it does again. */
export function excludeProject(
  settings: Settings,
  path: string,
  isExcluded: boolean,
): Promise<void> {
  return settings.change(async (save) => {
    const { excluded = [] } = (await settings.read()).saved;
    const others = excluded.filter((one) => one !== path);
    await save({ excluded: isExcluded ? [...others, path] : others });
  });
}
