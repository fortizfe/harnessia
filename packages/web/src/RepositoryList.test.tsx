// @vitest-environment jsdom
import type {
  FileChange,
  Repository,
  RepositoryState,
  ScanReport,
} from '@harnessia/core';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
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
  loaded: [],
  harness: { isStarted: false, plugins: [], instructions: [], servers: [], hooks: [] },
  ...more,
});
const changes: RepositoryState['changes'] = {
  total: 1,
  files: [{ path: 'a', status: 'modified' }],
};
const committed = (date: string, modified = false) => ({
  state: {
    branch: 'main',
    commit: { ...commit, date },
    modified,
    ...(modified && { changes }),
  },
});

const spare = {
  id: 'spare',
  name: 'spare',
  summary: '',
  tokens: { listed: 0, name: 0 },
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
  window.location.hash = 'key';
  asked = [];
  answer = async () => result('up-to-date');
  report = {
    scannedAt: '2026-12-26T12:00:00.000Z',
    agents: [],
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const list = async () =>
  within(await screen.findByRole('list', { name: 'Repositories' }));
const row = async (name: string) =>
  (await list()).findByRole('link', { name: new RegExp(`^${name}`) });
const names = async () =>
  (await list()).getAllByRole('link').map((a) => a.querySelector('strong')?.textContent);
/** The open repository. */
const detail = async (name: string) =>
  within(await screen.findByRole('article', { name }));
const open = async (name: string) => {
  await userEvent.click(await row(name));
  return detail(name);
};
const announced = () => screen.getByRole('status', { name: 'Checks' }).textContent;
const button = (name: string) => screen.findByRole('button', { name });
const headline = async () =>
  (await screen.findByRole('heading', { level: 2 })).textContent;

describe('list of repositories', () => {
  it('says how many need attention, and asks no remote by itself', async () => {
    report.repositories = [
      repository('alpha', committed('2026-12-25T12:00:00Z', true)),
      repository('beta'),
    ];
    render(<App />);

    expect(await headline()).toBe('1 of 2 repositories needs your attention');
    expect((await row('alpha')).textContent).toContain('Uncommitted changes');
    expect(asked).toEqual([]);
  });

  it('says that nothing is pending', async () => {
    render(<App />);
    expect(await headline()).toBe('2 repositories, nothing pending');
  });

  it('puts the latest commit first and those without commits last', async () => {
    report.repositories = [
      repository('none', { state: { modified: false } }),
      repository('old', committed('2024-01-01T12:00:00Z')),
      repository('new', committed('2026-12-20T12:00:00+09:00')),
    ];
    render(<App />);

    expect(await names()).toEqual(['new', 'old', 'none']);
    expect((await row('none')).textContent).toContain('No commits yet');
    // With none chosen, the first one is open.
    expect(await detail('new')).toBeDefined();
    expect((await row('new')).getAttribute('aria-current')).toBe('true');
  });

  it('keeps only those that need attention, and says how many', async () => {
    report.repositories = [
      repository('alpha'),
      repository('beta', committed('2026-12-25T12:00:00Z', true)),
    ];
    render(<App />);
    const filter = await button('Needs attention (1)');
    await userEvent.click(filter);

    expect(await names()).toEqual(['beta']);
    expect(filter.getAttribute('aria-pressed')).toBe('true');
    const shown = screen.getByRole('status', { name: 'Shown' });
    expect(shown.textContent).toBe('1 repository shown');

    report = { ...report, repositories: [repository('alpha')] };
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() =>
      expect(shown.textContent).toBe('No repositories match these filters'),
    );
  });

  it('explains an empty list', async () => {
    report.repositories = [];
    render(<App />);

    expect(await headline()).toBe('No repositories found');
    expect(screen.getByText(/Add your project folders/)).toBeDefined();
    expect(screen.queryByRole('button', { name: /attention|Check/ })).toBeNull();
  });

  it('lists only names and paths, and says why, without git', async () => {
    report.warnings = [
      { kind: 'git-missing', paths: ['/code/alpha'], message: 'Git is not installed.' },
    ];
    report.repositories = [repository('alpha', { state: undefined, url: undefined })];
    render(<App />);

    const alpha = await detail('alpha');
    expect(alpha.getByText('/code/alpha')).toBeDefined();
    expect(screen.queryByText(/could not read/)).toBeNull();
    expect(await headline()).toBe('1 repository');
    expect(screen.getByRole('note').textContent).toContain('Git is not installed.');
    expect(screen.queryByRole('button', { name: /Check|attention/ })).toBeNull();
  });
});

describe('timeline of last commits', () => {
  const zones = async () =>
    within(await screen.findByRole('region', { name: 'Last commit' }))
      .getAllByRole('button')
      .map((zone) => zone.textContent);

  beforeEach(() => {
    report.repositories = [
      repository('new', committed('2026-12-25T12:00:00Z')),
      repository('month', committed('2026-12-01T12:00:00Z', true)),
      repository('old', committed('2024-01-01T12:00:00Z', true)),
      repository('none', { state: { modified: false } }),
    ];
  });

  it('counts the repositories of each zone, but not those without commits', async () => {
    render(<App />);
    expect(await zones()).toEqual([
      '1 Past week',
      '1 Past month',
      '0 Past year',
      '1 Older',
    ]);
  });

  it('filters by zone, together with the other filter, and back', async () => {
    render(<App />);
    const older = await button('1 Older');
    await userEvent.click(older);
    expect(older.getAttribute('aria-pressed')).toBe('true');
    expect(await names()).toEqual(['old']);

    await userEvent.click(await button('1 Past month'));
    expect(older.getAttribute('aria-pressed')).toBe('false');
    expect(await names()).toEqual(['month']);

    await userEvent.click(await button('1 Past week'));
    await userEvent.click(await button('Needs attention (2)'));
    expect(screen.getByText('No repositories match these filters')).toBeDefined();

    await userEvent.click(await button('1 Past week'));
    expect(await names()).toEqual(['month', 'old']);
  });

  it('gives a dot to each one, that opens it and says what it is', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    const { container } = render(<App />);
    await zones();
    const dots = [...container.querySelectorAll('.plot a')];
    expect(dots).toHaveLength(3);
    await userEvent.click(await button('1 Older'));
    expect(dots.map((dot) => dot.hasAttribute('data-dimmed'))).toEqual([
      true,
      true,
      false,
    ]);

    await userEvent.hover(dots[1] as Element);
    const text = 'month25 days ago · Uncommitted changes';
    expect(container.querySelector('.tooltip')?.textContent).toBe(text);
    await userEvent.keyboard('{Escape}');
    expect(container.querySelector('.tooltip')).toBeNull();

    await userEvent.click(dots[1] as Element);
    expect(await detail('month')).toBeDefined();
  });

  it('does not keep a filter that can no longer be removed', async () => {
    render(<App />);
    await userEvent.click(await button('1 Older'));
    await userEvent.click(await button('Needs attention (2)'));
    expect(await names()).toEqual(['old']);

    report = {
      ...report,
      repositories: [repository('old', { state: undefined })],
      warnings: [{ kind: 'git-missing', paths: [], message: 'Git is not installed.' }],
    };
    await userEvent.click(await button('Refresh'));

    await screen.findByRole('note');
    expect(await names()).toEqual(['old']);
  });

  it('is not there when no repository has commits', async () => {
    report.repositories = [repository('none', { state: { modified: false } })];
    render(<App />);
    await row('none');
    expect(screen.queryByRole('region', { name: 'Last commit' })).toBeNull();
  });

  it('shows when the skills of a repository changed, if git knows', async () => {
    const version = { value: 'x', source: 'commit' as const };
    report.availableSkills = [
      { ...spare, version: { ...version, date: '2026-12-24T12:00:00Z' } },
      { ...spare, id: 'b', name: 'b', version: { value: 'y', source: 'hash' } },
    ];
    report.repositories = [
      repository('alpha', { skills: ['spare', 'b'] }),
      repository('beta', { skills: ['b'] }),
    ];
    render(<App />);

    expect((await open('alpha')).getByText('Past week').textContent).toBe('1 Past week');
    expect((await open('beta')).queryByText('Past week')).toBeNull();
  });
});

describe('commits per week', () => {
  /** Commits by how many weeks ago they are. */
  const active = (name: string, date: string, weeks: Record<number, number>) =>
    repository(name, {
      state: {
        branch: 'main',
        commit: { ...commit, date },
        activity: Array.from({ length: 52 }, (_, i) => weeks[51 - i] ?? 0),
      },
    });
  const summary = '14 commits in the last year, 12 in the busiest week';

  beforeEach(() => {
    report.repositories = [
      active('calm', '2026-12-25T12:00:00Z', { 0: 1 }),
      active('busy', '2026-12-20T12:00:00Z', { 0: 2, 3: 12 }),
      active('old', '2024-01-01T12:00:00Z', {}),
      repository('partial', committed('2026-12-01T12:00:00Z')),
    ];
  });

  it('gives the total in each row, or nothing when it is not known', async () => {
    render(<App />);
    expect((await row('calm')).textContent).toContain('1 commit');
    expect((await row('busy')).textContent).toContain('14 commits');
    expect((await row('old')).textContent).toContain('0 commits');
    expect((await row('partial')).textContent).not.toContain('commits');
  });

  it('sorts by the most active, those not known last, and back', async () => {
    render(<App />);
    expect(await names()).toEqual(['calm', 'busy', 'partial', 'old']);

    const sort = screen.getByRole('combobox', { name: 'Sort by' });
    await userEvent.selectOptions(sort, 'Most active');
    expect(await names()).toEqual(['busy', 'calm', 'old', 'partial']);

    await userEvent.selectOptions(sort, 'Latest commit');
    expect(await names()).toEqual(['calm', 'busy', 'partial', 'old']);
  });

  it('goes through the weeks with the keyboard', async () => {
    render(<App />);
    const busy = await open('busy');
    expect(busy.getByText(summary)).toBeDefined();
    const weeks = busy.getByRole('slider', { name: 'Commits per week' });
    expect(weeks.getAttribute('aria-valuetext')).toBe('2 commits, week of 19 Dec 2026');

    fireEvent.change(weeks, { target: { value: '48' } });

    expect(weeks.getAttribute('aria-valuetext')).toBe('12 commits, week of 28 Nov 2026');
    expect(document.querySelector('.tooltip')?.textContent).toBe(
      '12 commitsWeek of 28 Nov 2026',
    );
    fireEvent.blur(weeks);
    expect(document.querySelector('.tooltip')).toBeNull();
  });

  it('has the same in a table, with only the weeks that have commits', async () => {
    render(<App />);
    const busy = await open('busy');
    await userEvent.click(busy.getByText('Commits as a table'));

    const rows = busy.getAllByRole('row').map((one) => one.textContent);
    expect(rows).toEqual(['Week ofCommits', '19 Dec 20262', '28 Nov 202612']);
  });

  it('says why there is no chart', async () => {
    render(<App />);
    const old = await open('old');
    expect(old.getByText('No commits in the last year')).toBeDefined();
    expect(old.queryByRole('slider')).toBeNull();

    const partial = await open('partial');
    expect(partial.getByText('Commits could not be counted.')).toBeDefined();
    expect(partial.queryByRole('slider')).toBeNull();
  });
});

describe('open repository', () => {
  it('shows everything about it, with its own address', async () => {
    render(<App />);
    const beta = await open('beta');

    expect(window.location.hash).toBe('#key/repo/beta');
    for (const text of [
      'main',
      'aaaaaaa · 25 Dec 2026 · Fix it',
      'No uncommitted changes',
      '/code/beta',
      'https://github.com/you/beta.git',
      'No skills in this repository',
    ]) {
      expect(beta.getByText(text)).toBeDefined();
    }
    expect((await row('beta')).getAttribute('aria-current')).toBe('true');
    expect((await row('alpha')).getAttribute('aria-current')).toBeNull();
  });

  it('says what a repository is missing', async () => {
    report.repositories = [
      repository('empty', {
        url: undefined,
        state: { branch: 'main', modified: true, changes },
      }),
      repository('loose', { state: { commit } }),
      repository('broken', { state: undefined }),
    ];
    render(<App />);

    const empty = await open('empty');
    for (const text of ['No commits yet', 'No remote', '1 uncommitted change']) {
      expect(empty.getByText(text)).toBeDefined();
    }
    const loose = await open('loose');
    expect(loose.getByText('No branch (detached)')).toBeDefined();
    expect(loose.getByText('Could not be checked')).toBeDefined();
    const broken = await open('broken');
    expect(broken.getByText('Git could not read this repository.')).toBeDefined();
    expect(broken.queryByRole('button', { name: /^Check/ })).toBeNull();
  });

  describe('that needs attention', () => {
    const block = async (name: string) =>
      within((await open(name)).getByRole('region', { name: 'Needs attention' }));
    const changed = (total: number, files: FileChange[]) =>
      repository('alpha', {
        state: { branch: 'main', commit, modified: true, changes: { total, files } },
      });

    it('lists what changed and what to do, once', async () => {
      report.repositories = [
        changed(3, [
          { path: 'a <b>.txt', status: 'modified' },
          { path: 'folder/', status: 'new' },
          { path: 'gone', status: 'deleted' },
        ]),
        repository('beta'),
      ];
      render(<App />);

      const alpha = await block('alpha');
      expect(alpha.getByText('3 uncommitted changes')).toBeDefined();
      expect(alpha.getByText(/^Commit them/)).toBeDefined();
      const files = within(alpha.getByRole('list', { name: 'Changed files' }));
      expect(files.getAllByRole('listitem').map((one) => one.textContent)).toEqual([
        'Modified a <b>.txt',
        'New folder/',
        'Deleted gone',
      ]);
      expect(alpha.queryByText(/ more$/)).toBeNull();
      expect((await detail('alpha')).queryByText('Changes')).toBeNull();

      const beta = await open('beta');
      expect(beta.queryByRole('region', { name: 'Needs attention' })).toBeNull();
      expect(beta.getByText('No uncommitted changes')).toBeDefined();
    });

    it('says how many changes are not listed', async () => {
      const files = Array.from({ length: 100 }, (_, i) => ({
        path: `file-${i}`,
        status: 'new' as const,
      }));
      report.repositories = [changed(110, files)];
      render(<App />);

      const alpha = await block('alpha');
      expect(alpha.getByText('110 uncommitted changes')).toBeDefined();
      expect(alpha.getByText('10 more')).toBeDefined();
    });

    it.each([
      ['updates', undefined, /Updates available · checked at/, /git pull/],
      ['unreachable', 'Timed out', 'Timed out', /credentials/],
    ])('explains a check that ends in %s, once', async (status, reason, text, step) => {
      report.repositories = [changed(1, [{ path: 'a', status: 'modified' }])];
      answer = async () => result(status, reason);
      render(<App />);
      const alpha = await open('alpha');
      await userEvent.click(alpha.getByRole('button', { name: 'Check alpha' }));

      expect(await alpha.findByText(step)).toBeDefined();
      expect(alpha.getAllByText(text)).toHaveLength(1);
      expect(alpha.getByText('1 uncommitted change')).toBeDefined();

      answer = async () => result('up-to-date');
      await userEvent.click(alpha.getByRole('button', { name: 'Check alpha' }));
      expect(await alpha.findByText(/Up to date/)).toBeDefined();
      expect(alpha.queryByText(step)).toBeNull();
    });

    it('explains a check that failed', async () => {
      answer = async () => new Response(null, { status: 500 });
      render(<App />);
      const alpha = await open('alpha');
      await userEvent.click(alpha.getByRole('button', { name: 'Check alpha' }));

      const reasons = within(
        await alpha.findByRole('region', { name: 'Needs attention' }),
      );
      expect(reasons.getByText(/The check failed/)).toBeDefined();
      expect(reasons.getByText(/try again/)).toBeDefined();
    });
  });

  it('says so when it is no longer there', async () => {
    window.location.hash = 'key/repo/gone';
    render(<App />);

    expect(await detail('This repository is no longer there.')).toBeDefined();
  });

  it('stays open, and the filter too, after a refresh', async () => {
    report.repositories = ['alpha', 'beta'].map((name) =>
      repository(name, committed('2026-12-25T12:00:00Z', true)),
    );
    render(<App />);
    await open('beta');
    await userEvent.click(await button('Needs attention (2)'));
    report = {
      ...report,
      repositories: [
        repository('alpha'),
        repository('beta', { ...committed('2026-12-25T12:00:00Z', true), url: 'new' }),
      ],
    };
    await userEvent.click(await button('Refresh'));

    expect(await (await detail('beta')).findByText('new')).toBeDefined();
    expect(await names()).toEqual(['beta']);
  });

  it('opens a skill that is not installed and comes back to it', async () => {
    render(<App />);
    const alpha = await open('alpha');
    expect(alpha.getByText(/not installed · skills\/spare/)).toBeDefined();
    await userEvent.click(alpha.getByRole('link', { name: 'spare' }));
    expect(await screen.findByRole('heading', { name: 'spare' })).toBeDefined();

    await userEvent.click(screen.getByRole('link', { name: 'Back to repositories' }));

    await waitFor(() => expect(document.activeElement?.textContent).toBe('spare'));
    expect(await detail('alpha')).toBeDefined();
  });

  it('leaves the focus alone when a skill is left for another view', async () => {
    render(<App />);
    await userEvent.click((await detail('alpha')).getByRole('link', { name: 'spare' }));
    await screen.findByRole('heading', { name: 'spare' });
    const skills = screen.getByRole('link', { name: 'Skills' });

    await userEvent.click(skills);

    await screen.findByRole('searchbox');
    expect(document.activeElement).toBe(skills);
  });

  it('takes the focus on a narrow screen, and gives it back to its row', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('max-width'),
    }));
    render(<App />);
    const beta = await open('beta');
    await waitFor(() => expect(document.activeElement?.textContent).toBe('beta'));
    expect(document.activeElement?.tagName).toBe('H3');

    await userEvent.click(beta.getByRole('link', { name: 'Repositories' }));

    const link = await row('beta');
    await waitFor(() => expect(document.activeElement).toBe(link));
  });
});

describe('checks', () => {
  it('checks one repository and announces the result', async () => {
    render(<App />);
    await userEvent.click(await button('Check alpha'));

    const alpha = await detail('alpha');
    expect(await alpha.findByText(/Up to date · checked at/)).toBeDefined();
    expect((await row('alpha')).textContent).toContain('Up to date');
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
    expect((await row('e')).textContent).toContain('Waiting…');
    expect((await row('a')).textContent).toContain('Checking…');
    expect(all.getAttribute('aria-disabled')).toBe('true');

    pending.get('a')?.(new Response('', { status: 500 }));
    await waitFor(() => expect(asked).toEqual(['a', 'b', 'c', 'd', 'e']));
    expect(announced()).toBe('1 of 6 checked');

    for (const id of ['b', 'c', 'd', 'e', 'f']) {
      await waitFor(() => expect(pending.has(id)).toBe(true));
      pending.get(id)?.(result('updates'));
    }
    await waitFor(() => expect(announced()).toBe('6 of 6 checked'));
    expect((await row('a')).textContent).toContain('The check failed');
    expect((await row('f')).textContent).toContain('Updates available');
    expect(await headline()).toBe('6 of 6 repositories need your attention');
    expect(all.getAttribute('aria-disabled')).toBe('false');
  });

  it.each([
    ['not-comparable', 'This repository has no remote.', 'Cannot be compared'],
    ['unreachable', 'The remote did not answer in time.', 'Not reachable'],
  ])('explains a result %s', async (status, reason, label) => {
    answer = async () => result(status, reason);
    render(<App />);
    await userEvent.click(await button('Check alpha'));

    const alpha = await detail('alpha');
    expect((await alpha.findByText(new RegExp(label))).textContent).toContain(reason);
  });

  it('forgets a result when the branch or commit has changed', async () => {
    render(<App />);
    await userEvent.click(await button('Check alpha'));
    const alpha = await detail('alpha');
    await alpha.findByText(/Up to date/);

    report = {
      ...report,
      repositories: [repository('alpha', { state: { branch: 'main', modified: false } })],
    };
    await userEvent.click(await button('Refresh'));

    // Only the detail: the announcement of what happened stays.
    await waitFor(() => expect(alpha.queryByText(/Up to date/)).toBeNull());
    expect(announced()).toBe('alpha: Up to date');
  });
});
