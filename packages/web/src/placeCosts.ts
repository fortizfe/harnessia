/** Room that each dot takes, in pixels. */
export const SPOT = 16;
/** Part of the width for the skills that were never used: they tend to be the most. */
export const NEVER = 0.4;

interface Size {
  width: number;
  height: number;
}

/**
 * Centre of each dot, from the bottom left: tokens go up and uses to the right, where each
 * step multiplies them. Those that would cover another move to the side while there is room.
 */
export function placeCosts(
  items: { tokens: number; count?: number }[],
  { width, height }: Size,
): { x: number; y: number }[] {
  const most = Math.max(2, ...items.map(({ count = 0 }) => count));
  const top = Math.max(...items.map(({ tokens }) => tokens));
  const placed: { x: number; y: number }[] = [];
  const isFree = (x: number, y: number) =>
    !placed.some((dot) => Math.hypot(dot.x - x, dot.y - y) < SPOT);

  return items.map(({ tokens, count }) => {
    const line = NEVER * width;
    const start = (count ? line : 0) + SPOT / 2;
    const end = (count ? width : line) - SPOT / 2;
    const along = count ? Math.log(count) / Math.log(most) : 0.5;
    const exact = start + along * (end - start);
    const y = SPOT / 2 + (tokens / top) * (height - SPOT);

    let x = exact;
    for (let away = 0; away <= end - start; away += SPOT / 4) {
      const free = [exact + away, exact - away].find(
        (side) => side >= start && side <= end && isFree(side, y),
      );
      if (free === undefined) continue;
      x = free;
      break;
    }
    placed.push({ x, y });
    return { x, y };
  });
}
