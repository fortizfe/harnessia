// @vitest-environment jsdom
import type { ScanReport } from '@harnessia/core';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const installation = (path: string) => ({
  path,
  agent: 'claude-code',
  scope: 'personal' as const,
});

const report: ScanReport = {
  scannedAt: '2026-01-01T10:00:00.000Z',
  folders: [],
  skills: [
    {
      name: 'alpha',
      summary: 'Writes release notes',
      realPath: '/repo/alpha',
      installations: [installation('/a'), installation('/b')],
      origin: { kind: 'unknown' },
    },
    {
      name: 'beta',
      summary: '<img src=x onerror=alert(1)>',
      realPath: '/repo/beta',
      installations: [installation('/c')],
      origin: { kind: 'unknown' },
    },
  ],
  warnings: [
    {
      kind: 'broken-link',
      paths: ['/skills/gone'],
      message: 'The link target does not exist',
    },
  ],
};

const ok = (body: ScanReport) => new Response(JSON.stringify(body));

function serve(...replies: (() => Promise<Response>)[]) {
  const fetch = vi.fn(async () => ok(report));
  for (const reply of replies) fetch.mockImplementationOnce(reply);
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const names = () =>
  screen.queryAllByRole('heading', { level: 2 }).map((h) => h.textContent);
window.location.hash = 'session-key';

const loaded = () => screen.findByRole('heading', { name: 'alpha' });
const refreshButton = () => screen.getByRole('button', { name: 'Refresh' });
const searchBox = () => screen.getByRole('searchbox', { name: 'Search skills' });

describe('App', () => {
  it('announces that it is loading', () => {
    serve(() => new Promise<Response>(() => {}));
    render(<App />);

    expect(screen.getByText('Loading skills…')).toBeDefined();
  });

  it('lists name, summary, scope and installations', async () => {
    const fetch = serve();
    render(<App />);
    await loaded();

    expect(fetch).toHaveBeenCalledWith('/api/scan', {
      headers: { 'X-Harnessia-Token': 'session-key' },
    });
    const [first, second] = within(
      screen.getByRole('list', { name: 'Skills' }),
    ).getAllByRole('listitem');
    expect(first?.textContent).toContain('Writes release notes');
    expect(first?.textContent).toContain('personal');
    expect(first?.textContent).toContain('2 installations');
    expect(second?.textContent).toContain('1 installation');
  });

  it('shows skill text as text, never as HTML', async () => {
    serve();
    const { container } = render(<App />);
    await loaded();

    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeDefined();
    expect(container.querySelector('img')).toBeNull();
  });

  it('filters by name and summary and announces the count', async () => {
    const user = userEvent.setup();
    serve();
    render(<App />);
    await loaded();
    expect(screen.getByRole('status').textContent).toBe('2 skills');

    await user.type(searchBox(), 'RELEASE');
    expect(names()).toEqual(['alpha']);
    expect(screen.getByRole('status').textContent).toBe('1 skill');

    await user.clear(searchBox());
    await user.type(searchBox(), 'bet');
    expect(names()).toEqual(['beta']);
  });

  it('lets you clear a search without results', async () => {
    const user = userEvent.setup();
    serve();
    render(<App />);
    await loaded();

    await user.type(searchBox(), 'nothing');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));

    expect(names()).toEqual(['alpha', 'beta']);
    expect(document.activeElement).toBe(searchBox());
  });

  it('explains an empty list', async () => {
    serve(async () => ok({ ...report, skills: [], warnings: [] }));
    render(<App />);

    expect(await screen.findByText(/No skills found/)).toBeDefined();
  });

  it('shows each warning with its path', async () => {
    serve();
    render(<App />);
    await loaded();

    expect(screen.getByText('Warnings (1)')).toBeDefined();
    expect(screen.getByText('/skills/gone')).toBeDefined();
    expect(screen.getByText('The link target does not exist')).toBeDefined();
  });

  it('refreshes on demand, keeping the search and the focus', async () => {
    const user = userEvent.setup();
    const later = { ...report, scannedAt: '2026-01-01T11:30:00.000Z' };
    serve(
      async () => ok(report),
      async () => ok(later),
    );
    render(<App />);
    await loaded();
    await user.type(searchBox(), 'alpha');
    const before = screen.getByRole('time').textContent;

    await user.click(refreshButton());

    await vi.waitFor(() => expect(screen.getByRole('time').textContent).not.toBe(before));
    expect((searchBox() as HTMLInputElement).value).toBe('alpha');
    expect(document.activeElement).toBe(refreshButton());
  });

  it('refreshes when you come back, never twice at once', async () => {
    let finish = () => {};
    const slow = () =>
      new Promise<Response>((resolve) => {
        finish = () => resolve(ok(report));
      });
    const fetch = serve(async () => ok(report), slow);
    render(<App />);
    await loaded();

    fireEvent.focus(window);
    fireEvent(document, new Event('visibilitychange'));
    fireEvent.click(refreshButton());

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(refreshButton().getAttribute('aria-disabled')).toBe('true');
    finish();
    await vi.waitFor(() =>
      expect(refreshButton().getAttribute('aria-disabled')).toBe('false'),
    );
  });

  it('keeps the data and offers a retry when the server is gone', async () => {
    const user = userEvent.setup();
    serve(
      async () => ok(report),
      async () => {
        throw new TypeError('Failed to fetch');
      },
    );
    render(<App />);
    await loaded();

    await user.click(refreshButton());

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Is it still running',
    );
    expect(screen.getByRole('alert').textContent).toContain('open the new address');
    expect(names()).toEqual(['alpha', 'beta']);
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('says what to do with an address without the session key', async () => {
    serve(async () => new Response('{}', { status: 401 }));
    render(<App />);

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Open the address printed in your terminal',
    );
  });

  it('explains a failed first scan', async () => {
    serve(async () => new Response('{}', { status: 500 }));
    render(<App />);

    expect((await screen.findByRole('alert')).textContent).toContain('The scan failed');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDefined();
  });
});
