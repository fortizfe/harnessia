import { toPage } from '@harnessia/core/toPage';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { MapReport } from './MapReport';
import type { TeamReport } from './toReport';

/** The map as a page of its own. */
export function toHtml(report: TeamReport): string {
  const holder = document.createElement('div');
  const root = createRoot(holder);
  // React writes the names as text, whatever they have.
  flushSync(() => root.render(<MapReport report={report} />));
  const body = holder.innerHTML;
  root.unmount();
  if (!body) throw new Error('The report is empty');
  return toPage('Team base report', body);
}
