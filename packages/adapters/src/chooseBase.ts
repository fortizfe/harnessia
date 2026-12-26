import type { Repository, Settings } from '@harnessia/core';
import { findBaseProblem } from './findBaseProblem';
import { refuseDamaged } from './refuseDamaged';

/** Remembers the base of the team, or none. Gives the reason when it is refused. */
export async function chooseBase(
  settings: Settings,
  repository?: Repository,
): Promise<string | undefined> {
  const problem =
    (await refuseDamaged(settings)) ??
    (repository && (await findBaseProblem(repository)));
  if (!problem) await settings.change((save) => save({ base: repository?.path }));
  return problem;
}
