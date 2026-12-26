import type { Origin, Scope, Skill } from '@harnessia/core';
import { expect, it } from 'vitest';
import { layoutFlow, NODE } from './layoutFlow';

const mine: Origin = { kind: 'repository', name: 'you/skills', path: '/skills' };
const plugin: Origin = { kind: 'declared', name: 'tool', file: '/plugins.json' };
const skill = (origin: Origin, ...scopes: Scope[]) =>
  ({
    origin,
    installations: scopes.map((scope) => ({ scope, path: '/', agent: 'claude-code' })),
  }) as Skill;

it('joins each origin to its scopes, repositories first and unknown last', () => {
  const { sources, scopes, bands } = layoutFlow([
    skill({ kind: 'unknown' }, 'personal'),
    skill(plugin, 'plugin'),
    skill(plugin, 'plugin'),
    skill(mine, 'personal'),
  ]);

  expect(sources.map(({ name, count }) => [name, count])).toEqual([
    ['you/skills', 1],
    ['tool', 2],
    ['Unknown origin', 1],
  ]);
  expect(scopes.map(({ name, count }) => [name, count])).toEqual([
    ['Personal', 2],
    ['Plugin', 2],
  ]);
  expect(bands.map(({ title }) => title)).toEqual([
    'you/skills → Personal: 1 skill',
    'tool → Plugin: 2 skills',
    'Unknown origin → Personal: 1 skill',
  ]);
});

it('counts once a skill of two scopes, or twice in one, and draws it in both', () => {
  const { sources, scopes, bands } = layoutFlow([
    skill(mine, 'project', 'personal', 'project'),
  ]);

  expect(sources.map(({ count }) => count)).toEqual([1]);
  expect(scopes.map(({ name, count }) => [name, count])).toEqual([
    ['Personal', 1],
    ['Project', 1],
  ]);
  expect(bands).toHaveLength(2);
});

it('keeps apart two clones with the same name', () => {
  const { sources } = layoutFlow([
    skill(mine, 'personal'),
    skill({ ...mine, path: '/other' }, 'personal'),
  ]);
  expect(sources).toHaveLength(2);
});

it('gives each end room for a finger, and never crosses the bands of one end', () => {
  const many = Array.from({ length: 100 }, () => skill(plugin, 'plugin', 'personal'));
  const { sources, scopes, bands, height } = layoutFlow([
    ...many,
    skill(mine, 'personal'),
    skill({ kind: 'unknown' }, 'synced'),
  ]);

  for (const { size } of [...sources, ...scopes])
    expect(size).toBeGreaterThanOrEqual(NODE);
  for (const side of ['from', 'to'] as const) {
    const sorted = bands.toSorted((a, b) => a[side] - b[side]);
    sorted.forEach((band, i) => {
      expect(band[side]).toBeGreaterThanOrEqual(0);
      const next = sorted[i + 1]?.[side] ?? height;
      expect(band[side] + band.width).toBeLessThanOrEqual(next + 1e-9);
    });
  }
});
