import { toPage } from '@harnessia/core/toPage';
import { escapeHtml } from './escapeHtml';
import type { HarnessReport } from './summarize';

const number = (value: number) => value.toLocaleString('en');
const count = (value: number, one: string, many = `${one}s`) =>
  `${number(value)} ${value === 1 ? one : many}`;

/** The first cell of each row is its name. The title of the table is in `id`. */
function table(id: string, columns: string[], rows: string[][]): string {
  const head = columns.map((column) => `<th scope="col">${column}</th>`).join('');
  const body = rows.map(([name = '', ...cells]) => {
    // On a narrow screen there is no header.
    const values = cells.map(
      (cell, i) => `<td><span class="column">${columns[i + 1]}</span>${cell}</td>`,
    );
    return `<tr><th scope="row">${escapeHtml(name)}</th>${values.join('')}</tr>`;
  });
  return `<table aria-labelledby="${id}"><thead><tr>${head}</tr></thead><tbody>${body.join('')}</tbody></table>`;
}

const list = (items: string[]) =>
  `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`;

function describeUnused({ hasUsage, unused }: HarnessReport): string {
  if (!hasUsage)
    return '<p>It is not known which skills are used: Claude Code has not recorded any use on this computer.</p>';
  if (unused.length === 0) return '<p>Every skill that is loaded has been used.</p>';
  const rows = unused.map(({ name, tokens, repositories }) => [
    name,
    number(tokens),
    number(repositories),
  ]);
  return `<p>Claude Code has no recorded use of ${count(unused.length, 'skill')}, in any project. One that was installed a short time ago is here too.</p>
${table('unused', ['Skill', 'Tokens in every session', 'Repositories that load it'], rows)}`;
}

function describeCosts({ hasUsage, repositories }: HarnessReport): string {
  const columns = ['Repository', 'Tokens in every session'];
  const rows = repositories.map(({ name, tokens, unused }) => [
    name,
    number(tokens),
    ...(unused === undefined ? [] : [number(unused)]),
  ]);
  return `<p>What the names and descriptions of the skills add to every session of Claude Code. It is an estimate.</p>
${table('costs', hasUsage ? [...columns, 'Of skills never used'] : columns, rows)}`;
}

function describeUnknown({ unmeasured, unread }: HarnessReport): string {
  const items = [
    ...(unmeasured.length
      ? [`What skills cost and how much they are used in ${unmeasured.join(', ')}.`]
      : []),
    ...(unread
      ? [`${count(unread, 'thing')} could not be read: see the warnings of Harnessia.`]
      : []),
  ];
  return items.length ? `<h2>Not known</h2>${list(items)}` : '';
}

function describe(report: HarnessReport): string {
  const { skills, folders, hasUsage, unused, repositories, repeated, unread } = report;
  if (skills === 0)
    return `<p>No skills were found in the ${count(folders, 'search folder')}, nor in those of the user. Search folders can be changed in the panel of Harnessia.</p>`;
  const repeats = repeated.length ? `<h2>Repeated</h2>${list(repeated)}` : '';
  const [heaviest] = repositories;
  if (!heaviest)
    return `<p>No repositories were found, so it is not known what the ${count(skills, 'skill')} cost.</p>${repeats}`;

  const isClean = hasUsage && !unused.length && !repeated.length && !unread;
  const idle = heaviest.unused
    ? `, and ${number(heaviest.unused)} of them are of skills never used`
    : '';
  return `<p>Skills add up to ${number(heaviest.tokens)} tokens to every session of Claude Code${idle}.</p>
${isClean ? '<p>Nothing to improve: every skill that is loaded has been used, and none is repeated.</p>' : ''}
<h2 id="unused">Never used</h2>
${describeUnused(report)}
<h2 id="costs">Cost of each repository</h2>
${describeCosts(report)}
${repeats}`;
}

/** The report as a page of its own. */
export function toReportHtml(report: HarnessReport): string {
  const date = new Date(report.scannedAt).toLocaleDateString('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  });
  return toPage(
    'Harness report',
    `<main>
<h1>What this harness costs</h1>
<p>Scanned on <time datetime="${escapeHtml(report.scannedAt)}">${date}</time> with Harnessia.</p>
${describe(report)}
${describeUnknown(report)}
</main>`,
  );
}
