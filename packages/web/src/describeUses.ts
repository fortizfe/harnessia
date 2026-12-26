import type { Usage } from '@harnessia/core';

export function describeUses(usage: Usage | undefined): string {
  if (!usage) return 'No recorded uses';
  return usage.count === 1 ? '1 use' : `${usage.count.toLocaleString('en')} uses`;
}
