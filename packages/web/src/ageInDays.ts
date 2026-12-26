/** Exact days between two dates. A clock ahead of ours is not a commit from the future. */
export const ageInDays = (date: string, now: string) =>
  Math.max(0, (Date.parse(now) - Date.parse(date)) / 864e5);
