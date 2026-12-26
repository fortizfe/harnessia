import type { HookSet } from '@harnessia/core';
import { asFields } from './readJson';

/** How many hooks there are for each event, and never what they run. */
export function countHooks(events: unknown, file: string, plugin?: string): HookSet[] {
  return Object.entries(asFields(events)).flatMap(([event, groups]) => {
    const count = [groups].flat().flatMap((group) => asFields(group).hooks ?? []).length;
    return count > 0 ? [{ event, count, file, ...(plugin && { plugin }) }] : [];
  });
}
