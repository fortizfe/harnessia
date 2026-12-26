import type { Origin, Scope, Skill } from '@harnessia/core';
import { describeSkills } from './describeSkills';

/** Height of the smallest end, in pixels: enough for a finger. */
export const NODE = 48;
const GAP = 8;

const KINDS: Origin['kind'][] = ['repository', 'declared', 'unknown'];
const SCOPES: [scope: Scope, name: string][] = [
  ['personal', 'Personal'],
  ['project', 'Project'],
  ['plugin', 'Plugin'],
  ['synced', 'Synced'],
];

export const nameOf = (origin: Origin) =>
  origin.kind === 'unknown' ? 'Unknown origin' : origin.name;
/** Two clones of a repository share the name, but not the folder. */
export const sourceOf = (origin: Origin) =>
  `${origin.kind} ${origin.kind === 'repository' ? origin.path : nameOf(origin)}`;
export const hasScope = (skill: Skill, scope: Scope) =>
  skill.installations.some((installation) => installation.scope === scope);

/** Where the skills come from, where they are, and a band for each pair, in pixels. */
export function layoutFlow(skills: Skill[]) {
  const origins = [...Map.groupBy(skills, ({ origin }) => sourceOf(origin))]
    .flatMap(([key, own]) => (own[0] ? [{ key, own, origin: own[0].origin }] : []))
    .toSorted(
      (a, b) =>
        KINDS.indexOf(a.origin.kind) - KINDS.indexOf(b.origin.kind) ||
        b.own.length - a.own.length,
    );
  // A band as thick as it can be without making the drawing endless.
  const unit = Math.min(12, 420 / skills.length);

  const pairs = origins.flatMap(({ key, own, origin }) =>
    SCOPES.flatMap(([scope, name]) => {
      const count = own.filter((skill) => hasScope(skill, scope)).length;
      if (count === 0) return [];
      const title = `${nameOf(origin)} → ${name}: ${describeSkills(count)}`;
      return [{ source: key, kind: origin.kind, scope, title, width: count * unit }];
    }),
  );

  const left = stack(
    origins.map(({ key }) => pairs.filter(({ source }) => source === key)),
  );
  const present = SCOPES.filter(([key]) => pairs.some(({ scope }) => scope === key));
  const right = stack(present.map(([key]) => pairs.filter(({ scope }) => scope === key)));
  const height = Math.max(left.height, right.height);
  // The shorter side goes in the middle.
  const top = {
    sources: (height - left.height) / 2,
    scopes: (height - right.height) / 2,
  };

  return {
    height,
    top,
    sources: origins.map(({ key, own, origin }, i) => ({
      key,
      kind: origin.kind,
      name: nameOf(origin),
      count: own.length,
      size: left.sizes[i] ?? NODE,
    })),
    scopes: present.map(([key, name], i) => ({
      key,
      name,
      count: skills.filter((skill) => hasScope(skill, key)).length,
      size: right.sizes[i] ?? NODE,
    })),
    bands: pairs.map((pair) => ({
      ...pair,
      from: top.sources + (left.starts.get(pair) ?? 0),
      to: top.scopes + (right.starts.get(pair) ?? 0),
    })),
  };
}

/** Puts ends one under another, each with its bands together in its middle. */
function stack<Band extends { width: number }>(ends: Band[][]) {
  const starts = new Map<Band, number>();
  let height = 0;
  const sizes = ends.map((bands) => {
    const thickness = bands.reduce((all, { width }) => all + width, 0);
    const size = Math.max(NODE, thickness + GAP);
    let start = height + (size - thickness) / 2;
    for (const band of bands) {
      starts.set(band, start);
      start += band.width;
    }
    height += size;
    return size;
  });
  return { starts, sizes, height };
}
