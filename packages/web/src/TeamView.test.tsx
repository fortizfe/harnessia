// @vitest-environment jsdom
import type { Base, Repository, ScanReport } from '@harnessia/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const repository = (id: string, isStarted: boolean, more = {}): Repository => ({
  id,
  name: `you/${id}`,
  path: `/code/${id}`,
  url: `https://github.com/you/${id}`,
  skills: [],
  loaded: [],
  harness: { isStarted, plugins: [], instructions: [], servers: [], hooks: [] },
  ...more,
});
const commit = { id: 'abcdef1234', date: '2026-12-20T10:00:00Z', subject: 'Agree' };
const model = repository('model', true, { state: { branch: 'main', commit } });
const chosen: Base = {
  path: '/code/model',
  repository: 'model',
  projects: [],
  excluded: [],
  parts: [
    { id: 'skill a', kind: 'skill', name: 'review' },
    {
      id: 'package b',
      kind: 'package',
      name: 'tools',
      note: 'Its version is not fixed.',
    },
    { id: 'server c', kind: 'server', name: 'docs', reason: 'Add it by hand.' },
  ],
};
let report: ScanReport;
/** The base after each change, or why it is refused. */
let refusal: string | undefined;

beforeEach(() => {
  window.location.hash = '#key/team';
  window.scrollTo = () => {};
  refusal = undefined;
  report = {
    agents: [],
    skills: [],
    warnings: [],
    folders: [],
    availableSkills: [],
    scannedAt: '2026-12-26T10:00:00Z',
    repositories: [
      model,
      repository('app', false),
      repository('local', true, { url: undefined }),
      repository('other', true),
    ],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options: RequestInit) => {
      if (url === '/api/scan') return Response.json(report);
      if (url.endsWith('/check'))
        return Response.json({ status: 'updates', checkedAt: '2026-12-26T10:00:00Z' });
      if (url.startsWith('/api/base/projects/')) {
        const { isExcluded } = JSON.parse(String(options.body));
        const id = url.split('/').at(-1) ?? '';
        const base = report.base as Base;
        report = { ...report, base: { ...base, excluded: isExcluded ? [id] : [] } };
        return Response.json({});
      }
      if (refusal) return Response.json({ error: refusal }, { status: 422 });
      const id = JSON.parse(String(options.body)).repository;
      report = { ...report, base: id ? { ...chosen, repository: id } : undefined };
      return Response.json({});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('explains what a base is and only offers what can be one', async () => {
  render(<App />);

  await screen.findByRole('heading', { name: 'Choose the base of your team' });
  expect(screen.getByRole('link', { name: 'Team' }).ariaCurrent).toBeDefined();
  const options = within(screen.getByLabelText('Choose a repository'))
    .getAllByRole<HTMLOptionElement>('option')
    .map(({ textContent, disabled }) => [textContent, disabled]);
  expect(options).toEqual([
    ['Repository', true],
    ['you/model', false],
    ['you/app (no apm.yml)', true],
    ['you/local (no remote)', true],
    ['you/other', false],
  ]);
});

it('chooses, shows what it offers and stops using it', async () => {
  render(<App />);
  const select = await screen.findByLabelText('Choose a repository');
  await userEvent.selectOptions(select, 'you/model');
  await userEvent.click(screen.getByRole('button', { name: 'Use as team base' }));

  const status = screen.getByRole('status', { name: 'Team base' });
  await waitFor(() => expect(status.textContent).toBe('Team base saved'));
  expect(document.activeElement).toBe(screen.getByLabelText('Change it to'));
  const panel = within(screen.getByRole('region', { name: 'you/model' }));
  expect(panel.getByText('abcdef1')).toBeDefined();
  expect(panel.getByRole('heading', { name: 'Skills (1)' })).toBeDefined();
  expect(panel.getByRole('heading', { name: 'Other packages (1)' })).toBeDefined();
  expect(panel.getByText('Its version is not fixed.')).toBeDefined();
  expect(panel.getByText('Add it by hand.')).toBeDefined();
  expect(panel.queryByText(/may not be the version/)).toBeNull();

  await userEvent.click(screen.getByRole('button', { name: 'Stop using a base' }));
  await waitFor(() => expect(status.textContent).toBe('There is no team base now'));
  expect(screen.queryByRole('region', { name: 'you/model' })).toBeNull();
  expect(document.activeElement).toBe(screen.getByLabelText('Choose a repository'));
});

it('says why it is refused', async () => {
  refusal = 'Its apm.yml is not valid.';
  render(<App />);
  const select = await screen.findByLabelText('Choose a repository');
  await userEvent.selectOptions(select, 'you/other');
  await userEvent.click(screen.getByRole('button', { name: 'Use as team base' }));

  expect((await screen.findByRole('alert')).textContent).toBe(refusal);
});

it('warns when it may not be the version of the team', async () => {
  report.base = { ...chosen, unpublished: 'Its last commit is not pushed.' };
  render(<App />);

  expect(await screen.findByText(/Its last commit is not pushed/)).toBeDefined();
  // There is one in the list of repositories too, which is hidden.
  const [check] = screen.getAllByRole('button', { name: 'Check you/model' });
  await userEvent.click(check as HTMLElement);
  expect(await screen.findByText(/Its remote has something new/)).toBeDefined();
});

it('warns when it is gone, and lets choose another', async () => {
  report.base = {
    ...chosen,
    path: '/code/gone',
    repository: undefined,
    problem: 'It is not in the last scan.',
    parts: [],
  };
  render(<App />);

  expect(await screen.findByText('It is not in the last scan.')).toBeDefined();
  expect(screen.getByText('/code/gone')).toBeDefined();
  expect(screen.getByLabelText('Change it to')).toBeDefined();
  expect(screen.getByRole('button', { name: 'Stop using a base' })).toBeDefined();
});

describe('the map', () => {
  const same = [{ part: 'skill a' }, { part: 'server c' }];
  beforeEach(() => {
    const installed = 'a'.repeat(40);
    const expected = 'b'.repeat(40);
    report.base = {
      ...chosen,
      projects: [
        { repository: 'other', parts: same, updates: [], extras: 2 },
        {
          repository: 'app',
          extras: 0,
          updates: [
            { id: 'server c', kind: 'server', name: 'docs' },
            { id: 'skill a', kind: 'skill', name: 'review', reason: 'By hand.' },
          ],
          parts: [
            {
              part: 'skill a',
              outdated: { installed, expected },
              modified: ['x/SKILL.md'],
            },
            { part: 'server c', isMissing: true },
          ],
        },
        {
          repository: 'local',
          problem: 'It has no apm.lock.yaml.',
          parts: [],
          updates: [],
          extras: 0,
        },
      ],
    };
  });
  const table = () => screen.findByRole('table', { name: /follow/ });
  const texts = (row: HTMLElement) =>
    within(row)
      .getAllByRole('cell')
      .map((cell) => [...cell.querySelectorAll('.state')].map((one) => one.textContent));

  it('says who follows the base, and why the rest does not', async () => {
    render(<App />);

    const rows = within(await table()).getAllByRole('row');
    expect(screen.getByRole('heading', { name: /^1 of 3 repositories/ })).toBeDefined();
    // A package that no project was compared with has no column.
    const headers = within(rows[0] as HTMLElement).getAllByRole('columnheader');
    expect(headers.map((one) => one.textContent)).toEqual([
      'Repository',
      'review',
      'docs',
    ]);
    expect(rows[1]?.textContent).toContain('2 more, not of the base');
    expect(texts(rows[1] as HTMLElement)).toEqual([['Up to date'], ['Up to date']]);
    expect(texts(rows[2] as HTMLElement)).toEqual([
      ['Out of dateHas aaaaaaa, the base bbbbbbb', 'Changed by handx/SKILL.md'],
      ['Missing'],
    ]);
    expect(rows[3]?.textContent).toContain('Not comparableIt has no apm.lock.yaml.');
    expect(screen.getByRole('link', { name: 'you/app' }).getAttribute('href')).toBe(
      '#key/repo/app',
    );
  });

  it('can show only what differs', async () => {
    render(<App />);
    await table();
    const filter = screen.getByRole('button', { name: 'Only what differs (2)' });
    await userEvent.click(filter);

    expect(within(await table()).getAllByRole('row')).toHaveLength(3);
    expect(screen.queryByRole('rowheader', { name: /you\/other/ })).toBeNull();
  });

  it('brings a repository up to date, but not what was changed by hand', async () => {
    // jsdom does not have them.
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
    const files = [
      { path: '.mcp.json', state: 'changed' },
      { path: 'old.md', state: 'removed' },
    ];
    const sent: unknown[] = [];
    const others = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
      if (url === '/api/base/projects/app/update') {
        sent.push(JSON.parse(String(options.body)));
        return Response.json({ id: 'x', steps: [{ command: ['apm'] }], files });
      }
      if (url !== '/api/starts/x') return others(url, options);
      const base = report.base as Base;
      const projects = base.projects.map((one) =>
        one.repository === 'app' ? { ...one, parts: same, updates: [] } : one,
      );
      report = { ...report, base: { ...base, projects } };
      return new Response('{"ok":true,"message":"Done","files":["old.md"]}\n');
    });
    render(<App />);
    await table();
    expect(screen.queryByRole('button', { name: /up to date you\/other/ })).toBeNull();
    await userEvent.click(
      screen.getByRole('button', { name: 'Bring up to date you/app' }),
    );
    const name = 'Bring you/app up to date';
    const dialog = within(screen.getByRole('dialog', { name }));

    const box = (label: RegExp) =>
      dialog.getByRole<HTMLInputElement>('checkbox', { name: label });
    expect(box(/docs/).checked).toBe(true);
    expect(box(/review.*By hand/).disabled).toBe(true);
    expect(dialog.getByRole('region', { name: 'Changed by hand' }).textContent).toMatch(
      /restore them with Git.*x\/SKILL\.md/,
    );
    await userEvent.click(dialog.getByRole('button', { name: 'Download and review' }));
    expect(await dialog.findByText('Goes away')).toBeDefined();
    expect(sent).toEqual([{ parts: ['server c'] }]);

    await userEvent.click(dialog.getByRole('button', { name: 'Install' }));
    const status = dialog.getByRole('status');
    await waitFor(() =>
      expect(status.textContent).toBe('Done. The map shows how you/app is now'),
    );
    expect(dialog.getByText('old.md')).toBeDefined();
    expect(dialog.queryByText('.mcp.json')).toBeNull();
    // It is up to date: there is no button to go back to.
    await userEvent.click(dialog.getByRole('button', { name: 'Close' }));
    const title = screen.getByRole('heading', { name: /^2 of 3 repositories/ });
    expect(document.activeElement).toBe(title);
  });

  it('leaves a repository out, and in again', async () => {
    render(<App />);
    await table();
    await userEvent.click(screen.getByRole('button', { name: 'Leave out you/local' }));

    const status = screen.getByRole('status', { name: 'Map' });
    await waitFor(() => expect(status.textContent).toBe('you/local is left out'));
    expect(document.activeElement?.id).toBe('map');
    await userEvent.click(screen.getByText('Left out (1)'));
    await userEvent.click(screen.getByRole('button', { name: 'Include you/local' }));
    await waitFor(() => expect(status.textContent).toBe('you/local is in the map again'));
  });
});
