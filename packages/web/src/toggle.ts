/** A copy of a set with something put in, or taken out if it was there. */
export function toggle(all: Set<string>, id: string): Set<string> {
  const next = new Set(all);
  if (!next.delete(id)) next.add(id);
  return next;
}
