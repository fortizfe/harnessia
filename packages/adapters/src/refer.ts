import type { Published } from '@harnessia/core';
import { apmReference } from './apmReference';

const NOT_KNOWN = 'Its address is not known, so nobody else could install it.';

/** How to install something with APM, or why it cannot be done. */
export function refer(
  found: Published | { reason: string } | undefined,
  /** What to say when its commit is not known. */
  note: string,
): { reason: string } | { reference: string; note?: string } {
  if (!found) return { reason: NOT_KNOWN };
  if ('reason' in found) return found;
  const reference = apmReference(found);
  if (!reference) return { reason: 'APM cannot use the address it comes from.' };
  return { reference, ...(!found.commit && { note }) };
}
