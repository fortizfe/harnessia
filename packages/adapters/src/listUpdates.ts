import type { PartState } from '@harnessia/core';
import type { Part } from './Part';
import type { Fields } from './readJson';

const BY_HAND = 'You have changed it by hand.';

/** What would bring a project closer to its base. */
export function listUpdates(
  parts: Part[],
  states: PartState[],
  /** The MCP servers that Claude Code finds in the project. */
  servers: Fields,
  /** The base itself, if the project has all of it as one package. */
  whole?: Part,
): Part[] {
  const byId = new Map(parts.map((part) => [part.id, part]));
  const pending = states.filter(({ isMissing, outdated }) => isMissing || outdated);
  // One of its parts alone would be there twice.
  if (whole && pending.length > 0)
    return [states.some(({ modified }) => modified) ? refuse(whole, BY_HAND) : whole];

  return pending.flatMap(({ part: id, isMissing, modified }) => {
    const part = byId.get(id);
    if (!part) return [];
    if (modified) return refuse(part, BY_HAND);
    if (part.kind !== 'server') return part;
    if (!isMissing)
      return refuse(part, 'APM does not replace a server. Change it in apm.yml.');
    return Object.hasOwn(servers, part.name)
      ? refuse(part, 'It is already there, but APM did not install it.')
      : part;
  });
}

const refuse = ({ id, kind, name }: Part, reason: string): Part => ({
  id,
  kind,
  name,
  reason,
});
