import type { PartState } from '@harnessia/core';

const short = (version: string) =>
  /^[0-9a-f]{40,64}$/.test(version) ? version.slice(0, 7) : version;

/** What there is to say of a part of the base in a project, each with its details. */
export function describePart(
  state: Omit<PartState, 'part'>,
): { label: string; detail?: string }[] {
  const { isMissing, outdated, modified, unknown } = state;
  const all = [
    isMissing && { label: 'Missing' },
    outdated && {
      label: 'Out of date',
      detail: `Has ${short(outdated.installed)}, the base ${short(outdated.expected)}`,
    },
    modified && { label: 'Changed by hand', detail: modified.join(', ') },
    unknown && { label: 'Not known', detail: unknown },
  ].filter((one) => typeof one === 'object');
  return all.length > 0 ? all : [{ label: 'Up to date' }];
}
