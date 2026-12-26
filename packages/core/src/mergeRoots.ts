import type { Installation, SkillRoot } from './model';

/** A folder to read once, for all the agents that share it. */
export interface Place {
  path: string;
  isSkill?: boolean;
  skip: Set<string>;
  /** What is found there, except for its path. */
  uses: Omit<Installation, 'path'>[];
}

export function mergeRoots(roots: { agent: string; root: SkillRoot }[]): Place[] {
  const places = new Map<string, Place>();
  for (const { agent, root } of roots) {
    const { path, skip = [], isSkill, ...use } = root;
    // A plugin that is a skill may hold others.
    const key = `${path}\n${isSkill ?? false}`;
    const place = places.get(key) ?? { path, isSkill, skip: new Set(), uses: [] };
    for (const name of skip) place.skip.add(name);
    place.uses.push({ ...use, agent });
    places.set(key, place);
  }
  return [...places.values()];
}
