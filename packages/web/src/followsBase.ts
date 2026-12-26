import type { BaseProject, PartState } from '@harnessia/core';

/** Nothing is said about a part that is as the base says. */
export const isUpToDate = ({ part, ...differences }: PartState) =>
  Object.keys(differences).length === 0;

export const followsBase = ({ problem, parts }: BaseProject) =>
  !problem && parts.every(isUpToDate);
