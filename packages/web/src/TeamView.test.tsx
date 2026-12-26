// @vitest-environment jsdom
import type { Base, Repository, ScanReport } from '@harnessia/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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
  report.base = { path: '/code/gone', problem: 'It is not in the last scan.', parts: [] };
  render(<App />);

  expect(await screen.findByText('It is not in the last scan.')).toBeDefined();
  expect(screen.getByText('/code/gone')).toBeDefined();
  expect(screen.getByLabelText('Change it to')).toBeDefined();
  expect(screen.getByRole('button', { name: 'Stop using a base' })).toBeDefined();
});
