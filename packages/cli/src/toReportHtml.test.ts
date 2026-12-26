// @vitest-environment jsdom
import { expect, it } from 'vitest';
import type { HarnessReport } from './summarize';
import { toReportHtml } from './toReportHtml';

const report: HarnessReport = {
  scannedAt: '2026-12-26T10:00:00Z',
  skills: 3,
  folders: 2,
  hasUsage: true,
  unused: [{ name: '<script>alert("1")</script>', tokens: 1200, repositories: 2 }],
  repositories: [{ name: `<img src=x onerror='a'>`, tokens: 3000, unused: 1200 }],
  repeated: ['Different skills are named "<b>a</b>"'],
  unmeasured: ['Codex'],
  unread: 1,
};
const open = (changes: Partial<HarnessReport> = {}) => {
  const html = toReportHtml({ ...report, ...changes });
  return new DOMParser().parseFromString(html, 'text/html');
};
const said = (page: Document) => page.body.textContent?.replace(/\s+/g, ' ') ?? '';

it('says what is not used, what it costs and what is repeated', () => {
  const page = open();

  for (const one of [
    '26 December 2026 at 10:00 UTC',
    'up to 3,000 tokens',
    '1,200 of them',
    '<script>alert("1")</script>',
    `<img src=x onerror='a'>`,
    'Different skills are named "<b>a</b>"',
    'Codex',
    '1 thing could not be read',
  ])
    expect(said(page)).toContain(one);
  expect(page.querySelector('script, img, b, a, link')).toBeNull();
  expect(said(page)).not.toContain('Nothing to improve');
  for (const table of page.querySelectorAll('table')) {
    const title = table.getAttribute('aria-labelledby') ?? '';
    expect(page.getElementById(title)?.tagName).toBe('H2');
  }
});

it('says that there is nothing to improve only when it is known', () => {
  const clean = { unused: [], repeated: [], unread: 0 };

  expect(said(open(clean))).toContain('Nothing to improve');
  expect(said(open({ ...clean, unread: 1 }))).not.toContain('Nothing to improve');
  const unknown = said(open({ ...clean, hasUsage: false }));
  expect(unknown).not.toContain('Nothing to improve');
  expect(unknown).toContain('not known which skills are used');
});

it('explains itself without skills or without repositories', () => {
  const nothing = { unused: [], repositories: [], repeated: [], unread: 0 };

  const empty = said(open({ ...nothing, skills: 0 }));
  expect(empty).toContain('No skills were found in the 2 search folders');
  expect(empty).not.toContain('Nothing to improve');
  const homeless = said(open(nothing));
  expect(homeless).toContain('No repositories were found');
  expect(homeless).not.toContain('Nothing to improve');
});
