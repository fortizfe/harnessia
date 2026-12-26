import { expect, it } from 'vitest';
import { placeCosts } from './placeCosts';

const SIZE = { width: 600, height: 200 };
const item = (tokens: number, count?: number) => ({ tokens, count });

it('puts more tokens higher and more uses further to the right', () => {
  const [never, once, often] = placeCosts([item(10), item(50, 1), item(100, 90)], SIZE);

  expect(never?.x).toBeLessThan(once?.x ?? 0);
  expect(once?.x).toBeLessThan(often?.x ?? 0);
  expect(never?.y).toBeLessThan(once?.y ?? 0);
  expect(once?.y).toBeLessThan(often?.y ?? 0);
});

it('keeps every dot inside and the ones never used in their part', () => {
  const items = Array.from({ length: 90 }, (_, i) =>
    item(i % 7, i % 3 ? undefined : i + 1),
  );
  const places = placeCosts(items, { width: 300, height: 200 });

  for (const [i, { x, y }] of places.entries()) {
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(300);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(200);
    if (items[i]?.count === undefined) expect(x).toBeLessThan(120);
  }
});

it('does not cover a dot while there is room next to it', () => {
  const places = placeCosts([item(5), item(5), item(5)], SIZE);

  expect(new Set(places.map(({ x }) => x)).size).toBe(3);
});
