import type { Check } from './useChecks';

const SYMBOLS: Record<string, string> = {
  'up-to-date': '✓',
  updates: '↓',
  unreachable: '!',
  'not-comparable': '–',
};

/** The state of a repository at a glance. Always next to the same in words. */
export function StatusDot({ check, modified }: { check?: Check; modified?: boolean }) {
  const status =
    check &&
    ('pending' in check ? check.pending : (check.result?.status ?? 'unreachable'));

  return (
    <span
      className="dot"
      data-status={status}
      data-modified={modified || undefined}
      aria-hidden="true"
    >
      {status && SYMBOLS[status]}
    </span>
  );
}
