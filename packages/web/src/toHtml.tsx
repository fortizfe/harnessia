import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { MapReport } from './MapReport';
import type { TeamReport } from './toReport';

const STYLES = `
:root { color-scheme: light dark; }
body { margin: 0 auto; max-width: 80rem; padding: 1.5rem 1rem; font: 1rem/1.5 system-ui, sans-serif; overflow-wrap: anywhere; }
table { width: 100%; border-collapse: collapse; font-size: 0.875rem; }
th, td { padding: 0.5rem 0.75rem 0.5rem 0; border-bottom: 1px solid GrayText; text-align: left; vertical-align: top; }
tr { break-inside: avoid; }
.state, .note { display: block; }
.note { font-weight: 400; }
.differs .state { font-weight: 700; }
.column { display: none; }
@media screen and (max-width: 52rem) {
  table, tbody, tr, th, td { display: block; }
  thead { display: none; }
  tbody th, td { padding: 0.5rem 0; border: 0; }
  tbody th { font-size: 1rem; }
  tr { border-bottom: 1px solid GrayText; }
  .column { display: block; font-weight: 700; }
}
`;

/** A page that needs nothing else. It cannot run anything nor use the network. */
export function toHtml(report: TeamReport): string {
  const holder = document.createElement('div');
  const root = createRoot(holder);
  // React writes the names as text, whatever they have.
  flushSync(() => root.render(<MapReport report={report} />));
  const body = holder.innerHTML;
  root.unmount();
  if (!body) throw new Error('The report is empty');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width">
<title>Team base report</title>
<style>${STYLES}</style>
</head>
<body>${body}</body>
</html>
`;
}
