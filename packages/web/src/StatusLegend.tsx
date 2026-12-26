import { StatusDot } from './StatusDot';
import type { Check } from './useChecks';

const checked = (status: 'up-to-date' | 'updates' | 'unreachable'): Check => ({
  result: { status, checkedAt: '' },
  at: '',
});

export function StatusLegend() {
  return (
    <ul className="legend">
      <li>
        <StatusDot /> Not checked
      </li>
      <li>
        <StatusDot check={checked('up-to-date')} /> Up to date
      </li>
      <li>
        <StatusDot check={checked('updates')} /> Updates
      </li>
      <li>
        <StatusDot check={checked('unreachable')} /> Not reachable
      </li>
      <li>
        <StatusDot modified /> Uncommitted changes
      </li>
    </ul>
  );
}
