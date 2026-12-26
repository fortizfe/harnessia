import type { Repository, Settings } from '@harnessia/core';
import { findBaseProblem } from './findBaseProblem';

/** Remembers the base of the team, or none. Gives the reason when it is refused. */
export async function chooseBase(
  settings: Settings,
  repository?: Repository,
): Promise<string | undefined> {
  if ((await settings.read()).isDamaged)
    return `The configuration of Harnessia is not valid. Fix ${settings.file} first.`;
  const problem = repository && (await findBaseProblem(repository));
  if (!problem) await settings.change((save) => save({ base: repository?.path }));
  return problem;
}
