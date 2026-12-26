import { expect, it } from 'vitest';
import { formatAge } from './formatAge';

// Local times: what counts as today depends on where the reader is.
const now = new Date(2026, 5, 15, 9).toISOString();

it.each([
  [new Date(2026, 5, 15, 0, 1), 'today'],
  [new Date(2026, 5, 14, 23, 59), 'yesterday'],
  [new Date(2026, 5, 11, 12), '4 days ago'],
  [new Date(2026, 4, 16, 12), '30 days ago'],
  [new Date(2026, 4, 15, 12), '1 month ago'],
  [new Date(2025, 5, 16, 12), '11 months ago'],
  [new Date(2025, 5, 15, 12), '1 year ago'],
  [new Date(2023, 5, 1, 12), '3 years ago'],
  [new Date(2026, 5, 20, 12), 'today'],
])('%s is %s', (date, expected) => {
  expect(formatAge(date.toISOString(), now)).toBe(expected);
});
