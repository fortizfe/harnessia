import type { BaseProject, PartState } from '@harnessia/core';

/** Nothing is said about a part that is as the base says. */
export const isUpToDate = (state: Omit<PartState, 'part'>) =>
  !(state.isMissing || state.outdated || state.modified || state.unknown);

export const followsBase = ({ problem, parts }: BaseProject) =>
  !problem && parts.every(isUpToDate);
