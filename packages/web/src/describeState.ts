import type { LoadedState } from '@harnessia/core';

const LABELS = {
  on: 'On',
  'name-only': 'Only its name',
  'user-invocable-only': 'Only when you call it',
  off: 'Off',
};

/** Of most agents it is only known that they have the skill, not whether it is on. */
export function describeState({ state, decidedBy }: LoadedState): string {
  if (state) return LABELS[state];
  return decidedBy ? 'State not known' : 'Installed';
}
