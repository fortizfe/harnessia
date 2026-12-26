import { describe, expect, it } from 'vitest';
import { DOT, placeDots, zoneOf } from './placeDots';

it.each([
  [0, 0],
  [7, 0],
  [7.01, 1],
  [31, 1],
  [31.01, 2],
  [365, 2],
  [365.01, 3],
  [9000, 3],
])('puts %s days in zone %s', (age, zone) => {
  expect(zoneOf(age)).toBe(zone);
});

describe('placeDots', () => {
  it('goes from left to right as the age grows, whatever the order given', () => {
    const [old, recent, middle] = placeDots([800, 1, 40], 800);

    expect(recent?.x).toBeLessThan(200);
    expect(middle?.x).toBeGreaterThan(400);
    expect(old?.x).toBeGreaterThan(600);
    expect([old, recent, middle].map((dot) => dot?.level)).toEqual([0, 0, 0]);
  });

  it.each([
    ['many of the same day', Array(13).fill(3), 280],
    ['one of each edge', [0, 7, 7.01, 31, 31.01, 365, 365.01, 5000], 280],
    ['a busy year', Array.from({ length: 60 }, (_, i) => i * 13), 1000],
  ])('keeps apart and inside its zone: %s', (_, ages: number[], width) => {
    const dots = placeDots(ages, width);

    dots.forEach((dot, i) => {
      const zone = zoneOf(ages[i] ?? 0);
      expect(dot.x - DOT / 2).toBeGreaterThanOrEqual((zone * width) / 4);
      expect(dot.x + DOT / 2).toBeLessThanOrEqual(((zone + 1) * width) / 4);
      for (const other of dots.slice(i + 1)) {
        const touching = dot.level === other.level && Math.abs(dot.x - other.x) < DOT;
        expect(touching).toBe(false);
      }
    });
  });

  it('has nothing to place', () => {
    expect(placeDots([], 800)).toEqual([]);
  });
});
