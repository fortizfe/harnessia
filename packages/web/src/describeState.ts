import type { LoadedState } from '@harnessia/core';

const LABELS = {
  'name-only': 'Only its name',
  'user-invocable-only': 'Only when you call it',
  off: 'Off',
};

/** What is worth saying about the state of a skill, or nothing when it is just on. */
export function describeState({ state, decidedBy }: LoadedState): string | undefined {
  if (state === 'on') return undefined;
  const label = state ? LABELS[state] : 'State not known';
  return decidedBy ? `${label} · ${decidedBy}` : label;
}
