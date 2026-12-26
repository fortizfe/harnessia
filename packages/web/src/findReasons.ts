import type { Repository } from '@harnessia/core';
import type { Check } from './useChecks';

export type Reason = 'changes' | 'updates' | 'unreachable' | 'failed';

/** Why it needs attention, as far as the scan and its last check can tell. */
export function findReasons({ state }: Repository, check?: Check): Reason[] {
  const reasons: Reason[] = state?.changes ? ['changes'] : [];
  if (!check || 'pending' in check) return reasons;
  const status = check.result?.status ?? 'failed';
  if (status === 'up-to-date' || status === 'not-comparable') return reasons;
  return [...reasons, status];
}
