/** Room that each dot takes, with its ring and its gap, in pixels. */
export const DOT = 30;
/** Dots pile up to here before moving to the side. */
const PILE = 4;

/** Four zones of the same width: days inside a week matter as much as years. */
export const ZONES = [
  { name: 'Past week', days: 7 },
  { name: 'Past month', days: 31 },
  { name: 'Past year', days: 365 },
  { name: 'Older', days: Number.POSITIVE_INFINITY },
];

export const zoneOf = (age: number) => ZONES.findIndex(({ days }) => age <= days);

/** Centre and height of the dot of each age, in days, so that none covers another. */
export function placeDots(ages: number[], width: number): { x: number; level: number }[] {
  const oldest = Math.max(730, ...ages);
  const placed: { x: number; level: number }[] = [];
  // shortcut: every dot is compared with the rest, group them by zone past the hundreds.
  const isFree = (x: number, level: number) =>
    !placed.some((dot) => dot.level === level && Math.abs(dot.x - x) < DOT);

  return ages.map((age) => {
    const zone = zoneOf(age);
    const from = ZONES[zone - 1]?.days ?? 0;
    const to = Math.min(ZONES[zone]?.days ?? oldest, oldest);
    const start = (zone * width) / ZONES.length + DOT / 2;
    const end = ((zone + 1) * width) / ZONES.length - DOT / 2;
    const exact = start + ((age - from) / (to - from)) * (end - start);

    let dot = { x: exact, level: 0 };
    // Up, then to the side while the zone lasts, and up again without limit.
    while (!isFree(dot.x, dot.level)) {
      dot = { ...dot, level: dot.level + 1 };
      if (dot.level === PILE && dot.x + DOT <= end) dot = { x: dot.x + DOT, level: 0 };
    }
    placed.push(dot);
    return dot;
  });
}
