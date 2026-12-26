/** At a time: each one may run several git processes. */
const SIZE = 8;

export async function inBatches<T, R>(
  items: T[],
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += SIZE)
    results.push(...(await Promise.all(items.slice(i, i + SIZE).map(work))));
  return results;
}
