import { describeCheck } from './describeCheck';
import type { Check } from './useChecks';

/** A check in a few words; `CheckStatus` gives the details. */
export function describeProgress(check: Check): string {
  if ('pending' in check) return check.pending === 'waiting' ? 'Waiting…' : 'Checking…';
  return check.result ? describeCheck(check.result.status) : 'The check failed';
}
