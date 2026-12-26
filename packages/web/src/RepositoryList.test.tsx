// @vitest-environment jsdom
import type { Repository, ScanReport } from '@harnessia/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const commit = { id: 'a'.repeat(40), date: '2026-12-25T12:00:00Z', subject: 'Fix it' };
const repository = (name: string, more: Partial<Repository> = {}): Repository => ({
  id: name,
  name,
  path: `/code/${name}`,
  url: `https://github.com/you/${name}.git`,
  state: { branch: 'main', commit, modified: false },
  skills: [],
  ...more,
});

const spare = {
  id: 'spare',
  name: 'spare',
  summary: '',
  realPath: '/code/alpha/skills/spare',
  installations: [],
  origin: { kind: 'unknown' as const },
};

let report: ScanReport;
/** What each check answers; by default, up to date. */
let answer: (id: string) => Promise<Response>;
let asked: string[];

const result = (status: string, reason?: string) =>
  Response.json({ status, reason, checkedAt: '2026-01-01T10:02:00.000Z' });

beforeEach(() => {
  window.location.hash = 'key/repositories';
  asked = [];
  answer = async () => result('up-to-date');
  report = {
    scannedAt: '2026-01-01T10:00:00.000Z',
    folders: [],
    warnings: [],
    skills: [],
    availableSkills: [spare],
    repositories: [repository('alpha', { skills: ['spare'] }), repository('beta')],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url === '/api/scan') return Response.json(report);
      const id = /repositories\/(.*)\/check/.exec(url)?.[1];
      if (!id) return Response.json({ body: 'Text', invalidYaml: false });
      asked.push(id);
      return answer(id);
    }),
  );
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = async (name: string) =>
  within(
    (await screen.findByRole('heading', { level: 3, name })).closest('li') as HTMLElement,
  );
const announced = () => screen.getByRole('status', { name: 'Checks' }).textContent;
const button = (name: string) => screen.findByRole('button', { name });

describe('repositories view', () => {
  it('shows each repository, and asks no remote by itself', async () => {
    render(<App />);
    const alpha = await card('alpha');

    for (const text of [
      'main',
      'aaaaaaa · 25 Dec 2026 · Fix it',
      'No uncommitted changes',
      '/code/alpha',
      'https://github.com/you/alpha.git',
      'Skills (1)',
    ]) {
      expect(alpha.getByText(text, { exact: false })).toBeDefined();
    }
    expect(screen.getByText('2 repositories')).toBeDefined();
    expect(asked).toEqual([]);
  });

  it('says what a repository is missing', async () => {
    report.repositories = [
      repository('empty', { url: undefined, state: { branch: 'main', modified: true } }),
      repository('loose', { state: { commit, modified: false } }),
      repository('broken', { state: undefined }),
    ];
    render(<App />);

    const empty = await card('empty');
    for (const text of ['No commits yet', 'No remote', 'Uncommitted changes']) {
      expect(empty.getByText(text)).toBeDefined();
    }
    expect((await card('loose')).getByText('No branch (detached)')).toBeDefined();
    const broken = await card('broken');
    expect(broken.getByText('Git could not read this repository.')).toBeDefined();
    expect(broken.queryByRole('button')).toBeNull();
  });

  it('checks one repository and announces the result', async () => {
    render(<App />);
    await userEvent.click(await button('Check alpha'));

    const alpha = await card('alpha');
    expect(await alpha.findByText(/Up to date · checked at/)).toBeDefined();
    expect(announced()).toBe('alpha: Up to date');
    expect(asked).toEqual(['alpha']);
  });

  it('checks them all, four at a time, and a failure stops none', async () => {
    const names = ['a', 'b', 'c', 'd', 'e', 'f'];
    report.repositories = names.map((name) => repository(name));
    const pending = new Map<string, (response: Response) => void>();
    answer = (id) => new Promise((done) => pending.set(id, done));
    render(<App />);
    const all = await button('Check all');

    await userEvent.click(all);

    expect(asked).toEqual(['a', 'b', 'c', 'd']);
    expect((await card('e')).getByText('Waiting…')).toBeDefined();
    expect((await card('a')).getByText('Checking…')).toBeDefined();
    expect(all.getAttribute('aria-disabled')).toBe('true');

    pending.get('a')?.(new Response('', { status: 500 }));
    await waitFor(() => expect(asked).toEqual(['a', 'b', 'c', 'd', 'e']));
    expect(announced()).toBe('1 of 6 checked');

    for (const id of ['b', 'c', 'd', 'e', 'f']) {
      await waitFor(() => expect(pending.has(id)).toBe(true));
      pending.get(id)?.(result('updates'));
    }
    await waitFor(() => expect(announced()).toBe('6 of 6 checked'));
    expect((await card('a')).getByText(/The check failed/)).toBeDefined();
    expect((await card('f')).getByText(/Updates available/)).toBeDefined();
    expect(all.getAttribute('aria-disabled')).toBe('false');
  });

  it.each([
    ['not-comparable', 'This repository has no remote.', 'Cannot be compared'],
    ['unreachable', 'The remote did not answer in time.', 'Not reachable'],
  ])('explains a result %s', async (status, reason, label) => {
    answer = async () => result(status, reason);
    render(<App />);
    await userEvent.click(await button('Check alpha'));

    const alpha = await card('alpha');
    expect((await alpha.findByText(new RegExp(label))).textContent).toContain(reason);
  });

  it('forgets a result when the branch or commit has changed', async () => {
    render(<App />);
    await userEvent.click(await button('Check alpha'));
    await (await card('alpha')).findByText(/Up to date/);

    report = {
      ...report,
      repositories: [repository('alpha', { state: { branch: 'main', modified: false } })],
    };
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));

    // Only the card: the announcement of what happened stays.
    const alpha = await card('alpha');
    await waitFor(() => expect(alpha.queryByText(/Up to date/)).toBeNull());
  });

  it('opens a skill that is not installed and comes back to it', async () => {
    render(<App />);
    const alpha = await card('alpha');
    expect(alpha.getByText(/not installed · skills\/spare/)).toBeDefined();
    await userEvent.click(alpha.getByText('Skills (1)', { exact: false }));
    await userEvent.click(alpha.getByRole('link', { name: 'spare' }));
    expect(await screen.findByRole('heading', { name: 'spare' })).toBeDefined();

    await userEvent.click(screen.getByRole('link', { name: 'Back to repositories' }));

    await waitFor(() => expect(document.activeElement?.textContent).toBe('spare'));
  });

  it('leaves the focus alone when a skill is left for another view', async () => {
    render(<App />);
    const alpha = await card('alpha');
    await userEvent.click(alpha.getByText('Skills (1)', { exact: false }));
    await userEvent.click(alpha.getByRole('link', { name: 'spare' }));
    await screen.findByRole('heading', { name: 'spare' });
    const skills = screen.getByRole('link', { name: 'Skills' });

    await userEvent.click(skills);

    await screen.findByRole('searchbox');
    expect(document.activeElement).toBe(skills);
  });

  it('says when the changes of a repository could not be checked', async () => {
    report.repositories = [repository('alpha', { state: { branch: 'main', commit } })];
    render(<App />);

    expect((await card('alpha')).getByText('Could not be checked')).toBeDefined();
  });

  it('lists only names and paths, and says why, without git', async () => {
    report.warnings = [
      { kind: 'git-missing', paths: ['/code/alpha'], message: 'Git is not installed.' },
    ];
    report.repositories = [repository('alpha', { state: undefined, url: undefined })];
    render(<App />);

    const alpha = await card('alpha');
    expect(alpha.getByText('/code/alpha')).toBeDefined();
    expect(alpha.queryByText(/could not read/)).toBeNull();
    expect(screen.getByRole('note').textContent).toContain('Git is not installed.');
    expect(screen.queryByRole('button', { name: /Check/ })).toBeNull();
  });
});
