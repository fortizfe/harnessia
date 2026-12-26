/** The next 5, 10, 20, 50, 100… so that the scale is easy to read. */
export function roundUp(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((times) => times * power >= value) ?? 10;
  return Math.max(5, step * power);
}
