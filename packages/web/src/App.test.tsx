// @vitest-environment jsdom
import type { ScanReport, Skill } from '@harnessia/core';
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
  agents: [],
  folders: [],
  repositories: [],
  availableSkills: [],
  skills: [
    {
      name: 'alpha',
      summary: 'Writes release notes',
      tokens: { listed: 0, name: 0 },
      id: 'alpha',
      realPath: '/repo/alpha',
      installations: [installation('/a'), installation('/b')],
      origin: { kind: 'unknown' },
    },
    {
      name: 'beta',
      summary: '<img src=x onerror=alert(1)>',
      tokens: { listed: 0, name: 0 },
      id: 'beta',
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
  const fetch = vi.fn(async (..._: Parameters<typeof globalThis.fetch>) => ok(report));
  for (const reply of replies) fetch.mockImplementationOnce(reply);
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const names = () =>
  screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);
window.location.hash = 'session-key/skills';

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
    expect(screen.getByRole('status', { name: 'Results' }).textContent).toBe('2 skills');

    await user.type(searchBox(), 'RELEASE');
    expect(names()).toEqual(['alpha']);
    expect(screen.getByRole('status', { name: 'Results' }).textContent).toBe('1 skill');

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
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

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

    // Folded: the number says it all until someone wants to know more.
    expect(screen.getByText('Warnings (1)').closest('details')?.open).toBe(false);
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

  const node = (name: string) => screen.getByRole('button', { name });
  const pressed = () =>
    screen.queryAllByRole('button', { pressed: true }).map((one) => one.textContent);

  it('says how many come from repositories and opens the one chosen', async () => {
    const [alpha, beta] = report.skills as [Skill, Skill];
    const origin = { kind: 'repository' as const, name: 'you/skills', path: '/skills' };
    serve(async () =>
      ok({
        ...report,
        skills: [
          { ...alpha, origin },
          { ...beta, origin: { kind: 'unknown' } },
        ],
        repositories: [
          {
            id: 'r1',
            name: 'you/skills',
            path: '/skills',
            skills: [],
            loaded: [],
            harness: {
              isStarted: false,
              plugins: [],
              instructions: [],
              servers: [],
              hooks: [],
            },
          },
        ],
      }),
    );
    render(<App />);
    await loaded();
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(
      '1 of 2 skills comes from your repositories',
    );
    const open = () => screen.queryByRole('link', { name: 'Open repository' });

    await userEvent.click(node('1 Unknown origin'));
    expect(open()).toBeNull();
    await userEvent.click(node('1 you/skills'));
    expect(names()).toEqual(['alpha']);
    expect(open()?.getAttribute('href')).toMatch(/^#.*\/repo\/r1$/);

    await userEvent.click(node('1 you/skills'));
    expect(names()).toEqual(['alpha', 'beta']);
    expect(open()).toBeNull();
  });

  it('does not say where they come from when git is missing', async () => {
    const warning = { kind: 'git-missing' as const, paths: [], message: 'No git' };
    serve(async () => ok({ ...report, warnings: [warning] }));
    render(<App />);
    await loaded();
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('2 skills');
  });

  it('chooses a band, which is an origin and a scope, and takes it back', async () => {
    serve(async () => ok(report));
    const { container } = render(<App />);
    await loaded();
    const band = container.querySelector('.flow path') as Element;

    await userEvent.click(band);
    expect(pressed()).toHaveLength(2);
    await userEvent.click(band);
    expect(pressed()).toEqual([]);
  });

  it('combines scope, origin and search, and clears them at once', async () => {
    const [alpha, beta] = report.skills as [Skill, Skill];
    const project = {
      ...installation('/p'),
      scope: 'project' as const,
      project: '/code/app',
    };
    serve(async () =>
      ok({
        ...report,
        skills: [
          { ...alpha, installations: [installation('/a'), project] },
          { ...beta, origin: { kind: 'declared', name: 'x', file: '/f' } },
          {
            ...beta,
            id: 'gamma',
            name: 'gamma',
            realPath: '/g',
            installations: [project],
          },
        ],
      }),
    );
    render(<App />);
    await loaded();
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();

    await userEvent.click(node('2 Project'));
    expect(names()).toEqual(['alpha', 'gamma']);
    expect(screen.getByRole('status', { name: 'Results' }).textContent).toBe('2 skills');
    await userEvent.click(node('2 Personal'));
    expect(names()).toEqual(['alpha', 'beta']);
    await userEvent.click(node('1 x'));
    expect(pressed()).toEqual(['1 x', '2 Personal']);
    expect(names()).toEqual(['beta']);
    await userEvent.type(searchBox(), 'alpha');
    expect(names()).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(names()).toEqual(['alpha', 'beta', 'gamma']);
    expect(document.activeElement).toBe(searchBox());
  });

  it('filters by agent, along with the rest', async () => {
    const [alpha, beta] = report.skills as [Skill, Skill];
    const codex = { ...installation('/a'), agent: 'codex' };
    const agent = (id: string, name: string) => ({
      id,
      name,
      isConfigured: true,
      hasUsage: false,
    });
    serve(async () =>
      ok({
        ...report,
        agents: [
          agent(installation('/a').agent, 'Claude Code'),
          agent('codex', 'Codex'),
          agent('cursor', 'Cursor'),
        ],
        skills: [{ ...alpha, installations: [installation('/a'), codex] }, beta],
      }),
    );
    render(<App />);
    await loaded();
    // One folder that two agents read.
    const card = screen.getByRole('link', { name: 'alpha' }).closest('li');
    expect(card?.textContent).toContain('1 installation');
    const agents = screen.getByRole('combobox', { name: 'Agent' });
    // Cursor has none.
    expect(agents.textContent).toBe('AnyClaude CodeCodex');

    await userEvent.selectOptions(agents, 'Codex');
    expect(names()).toEqual(['alpha']);
    await userEvent.type(searchBox(), 'beta');
    expect(names()).toEqual([]);
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(names()).toEqual(['alpha', 'beta']);
  });

  describe('search folders', () => {
    const folders = [
      { path: '/home/code' },
      { path: '/home/gone', problem: 'This folder does not exist.' },
      { path: '/home/app', current: true },
    ];
    const withFolders = async () => ok({ ...report, folders });
    const added = async () => ok({ ...report, folders: [{ path: '/home/new' }] });

    async function open(...replies: (() => Promise<Response>)[]) {
      const fetch = serve(withFolders, ...replies);
      render(<App />);
      await loaded();
      await userEvent.click(screen.getByText('Search folders (3)'));
      return fetch;
    }
    const field = () => screen.getByRole('textbox', { name: 'Add a folder' });

    it('are listed, and the current one cannot be removed', async () => {
      await open();

      expect(screen.getByText('/home/app').closest('li')?.textContent).toContain(
        'Current folder',
      );
      expect(screen.getByText('/home/gone').closest('li')?.textContent).toContain(
        'does not exist',
      );
      const buttons = screen.getAllByRole('button', { name: /^Remove/ });
      expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
        'Remove /home/code',
        'Remove /home/gone',
      ]);
    });

    it('are added, scanning again', async () => {
      const fetch = await open(async () => new Response('{}'), added);

      await userEvent.type(field(), '~/new{Enter}');

      expect(await screen.findByText('/home/new')).toBeDefined();
      expect(fetch).toHaveBeenNthCalledWith(2, '/api/folders', {
        method: 'POST',
        headers: {
          'X-Harnessia-Token': 'session-key',
          'Content-Type': 'application/json',
        },
        body: '{"path":"~/new"}',
      });
      expect((field() as HTMLInputElement).value).toBe('');
      expect(screen.getByText('Folder added')).toBeDefined();
    });

    it('explain next to the field why one is refused, and keep it', async () => {
      const refusal = JSON.stringify({ error: 'This is not a folder.' });
      await open(async () => new Response(refusal, { status: 422 }));

      await userEvent.type(field(), '~/file{Enter}');

      const message = await screen.findByText('This is not a folder.');
      expect(message.getAttribute('role')).toBe('alert');
      expect(field().getAttribute('aria-describedby')).toBe(message.id);
      expect(field().getAttribute('aria-invalid')).toBe('true');
      expect((field() as HTMLInputElement).value).toBe('~/file');
      expect(document.activeElement).toBe(field());
    });

    it('say so when the server is gone', async () => {
      await open(async () => {
        throw new TypeError('Failed to fetch');
      });

      await userEvent.type(field(), '~/x{Enter}');

      expect((await screen.findByRole('alert')).textContent).toContain('still running');
    });

    it('are removed without losing the focus', async () => {
      const fetch = await open(async () => new Response('{}'), added);

      await userEvent.click(screen.getByRole('button', { name: 'Remove /home/code' }));

      expect(await screen.findByText('Folder removed')).toBeDefined();
      expect(fetch.mock.calls[1]).toMatchObject([
        '/api/folders',
        { method: 'DELETE', body: '{"path":"/home/code"}' },
      ]);
      expect(document.activeElement?.tagName).toBe('SUMMARY');
    });

    it('show the result of the last scan, even if an older one ends later', async () => {
      let finishOld = (_: Response) => {};
      const old = () =>
        new Promise<Response>((resolve) => {
          finishOld = resolve;
        });
      await open(old, async () => new Response('{}'), added);
      fireEvent.click(refreshButton());

      await userEvent.type(field(), '~/new{Enter}');
      expect(await screen.findByText('/home/new')).toBeDefined();
      finishOld(await withFolders());
      await new Promise((resolve) => setTimeout(resolve));

      expect(screen.getByText('/home/new')).toBeDefined();
      expect(refreshButton().getAttribute('aria-disabled')).toBe('false');
    });
  });
});
