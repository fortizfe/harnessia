import type { Repository } from '@harnessia/core';
import type { Check } from './useChecks';

/** There is something to do in it, as far as the scan and its last check can tell. */
export function needsAttention({ state }: Repository, check?: Check): boolean {
  if (state?.modified) return true;
  if (!check || 'pending' in check) return false;
  const status = check.result?.status;
  return !status || status === 'updates' || status === 'unreachable';
}
