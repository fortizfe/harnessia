const midnight = (date: string) => new Date(date).setHours(0, 0, 0, 0);

const ago = (count: number, unit: string) =>
  `${count} ${unit}${count === 1 ? '' : 's'} ago`;

/** How long before `now` a date was, in days of the calendar of the reader. */
export function formatAge(date: string, now: string): string {
  // Rounded, as a day of 23 or 25 hours is still one day.
  const days = Math.round((midnight(now) - midnight(date)) / 864e5);
  if (days < 1) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 31) return ago(days, 'day');
  if (days < 365) return ago(Math.floor(days / 30.42), 'month');
  return ago(Math.floor(days / 365), 'year');
}
