// @vitest-environment jsdom
import type { Base, Repository } from '@harnessia/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TeamMap } from './TeamMap';

const SECRETS = ['somebody', 'SECRET', 'session-key', 'id-of-'];
const repository = (id: string, name: string) =>
  ({
    id: `id-of-${id}`,
    name,
    path: `/Users/somebody/${id}`,
    url: `https://user:SECRET@github.com/you/${id}`,
    state: {
      branch: 'SECRET',
      commit: { id: 'abc', date: '2026-12-20T10:00:00Z', subject: 'SECRET' },
    },
  }) as unknown as Repository;
const repositories = [
  repository('team', 'you/team'),
  repository('app', '<img src=x onerror=alert(1)>'),
  repository('same', 'you/same'),
  // Somebody keeps the whole home in Git, and its folder is the name of the user.
  { ...repository('old', 'somebody'), path: '/Users/somebody' },
];
const base = {
  path: '/Users/somebody/team',
  repository: 'id-of-team',
  unpublished: 'Its last commit is not pushed.',
  parts: [
    { id: 'skill a', kind: 'skill', name: 'review', note: 'SECRET' },
    { id: 'server b', kind: 'server', name: 'docs' },
  ],
  projects: [
    {
      repository: 'id-of-app',
      parts: [
        { part: 'skill a', modified: ['x/SKILL.md'], later: 'SECRET' },
        { part: 'server b', isMissing: true },
      ],
      updates: [{ id: 'server b', kind: 'server', name: 'docs', note: 'SECRET' }],
      extras: 2,
    },
    {
      repository: 'id-of-same',
      parts: [{ part: 'skill a' }, { part: 'server b' }],
      updates: [],
      extras: 0,
    },
    {
      repository: 'id-of-old',
      problem: 'It has no apm.lock.yaml.',
      parts: [],
      updates: [],
      extras: 0,
    },
  ],
  excluded: ['id-of-x'],
} as unknown as Base;

let saved: { name: string; blob: Blob }[];
const createObjectURL = vi.fn();

beforeEach(() => {
  window.location.hash = 'session-key';
  saved = [];
  let last: Blob;
  createObjectURL.mockReset().mockImplementation((blob: Blob) => {
    last = blob;
    return 'blob:x';
  });
  Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    saved.push({ name: this.download, blob: last });
  });
  // jsdom does not have it.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function open(isFiltered = false) {
  render(
    <TeamMap
      base={base}
      repositories={repositories}
      scannedAt="2026-12-26T10:00:00Z"
      onRescan={async () => {}}
    />,
  );
  if (isFiltered) await userEvent.click(screen.getByRole('button', { name: /^Only/ }));
  await userEvent.click(screen.getByRole('button', { name: 'Export' }));
  return within(screen.getByRole('dialog', { name: 'Export the map' }));
}
async function download(format: 'HTML' | 'JSON') {
  await userEvent.click(screen.getByRole('button', { name: `Download ${format}` }));
  const reader = new FileReader();
  return new Promise<string>((resolve) => {
    reader.onload = () => resolve(String(reader.result));
    reader.readAsText(saved.at(-1)?.blob as Blob);
  });
}

it('says what the file has, and that it ignores the filter', async () => {
  const dialog = await open(true);

  const [, names, , excluded] = dialog.getAllByRole('listitem');
  expect(names?.textContent).toContain('the 3 of the map, not only of those that differ');
  expect(excluded?.textContent).toContain('left out (1)');
  expect(saved).toEqual([]);
  expect(JSON.parse(await download('JSON')).repositories).toHaveLength(3);
});

it('has the same in both formats, and nothing of this computer', async () => {
  await open();

  const text = await download('JSON');
  expect(saved[0]?.name).toBe('team-base-2026-12-26.json');
  expect(JSON.parse(text)).toEqual({
    version: 1,
    scannedAt: '2026-12-26T10:00:00Z',
    base: {
      name: 'you/team',
      commit: { id: 'abc', date: '2026-12-20T10:00:00Z' },
      unpublished: 'Its last commit is not pushed.',
    },
    summary: { repositories: 3, following: 1, excluded: 1 },
    repositories: [
      {
        name: '<img src=x onerror=alert(1)>',
        followsBase: false,
        parts: [
          { kind: 'skill', name: 'review', modified: ['x/SKILL.md'] },
          { kind: 'server', name: 'docs', isMissing: true },
        ],
        extras: 2,
      },
      {
        name: 'you/same',
        followsBase: true,
        parts: [
          { kind: 'skill', name: 'review' },
          { kind: 'server', name: 'docs' },
        ],
        extras: 0,
      },
      {
        name: 'Home folder',
        followsBase: false,
        problem: 'It has no apm.lock.yaml.',
        parts: [],
        extras: 0,
      },
    ],
  });

  const html = await download('HTML');
  expect(saved[1]?.name).toBe('team-base-2026-12-26.html');
  const page = new DOMParser().parseFromString(html, 'text/html');
  expect(page.querySelector('img, script, a, link, button')).toBeNull();
  expect(page.querySelector('h2')?.textContent).toBe(
    '1 of 3 repositories follow the base',
  );
  const said = page.body.textContent;
  for (const one of [
    'you/team',
    'abc',
    'not pushed',
    '20 December 2026',
    '26 December 2026',
    'Left out of it: 1',
    '<img src=x onerror=alert(1)>',
    'Changed by handx/SKILL.md',
    'Missing',
    'Up to date',
    '2 more, not of the base',
    'It has no apm.lock.yaml.',
  ])
    expect(said).toContain(one);
  for (const secret of SECRETS) expect(text + html).not.toContain(secret);
});

it('says when it fails, and can be tried again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  createObjectURL.mockImplementationOnce(() => {
    throw new Error('No memory');
  });
  const dialog = await open();
  await userEvent.click(dialog.getByRole('button', { name: 'Download HTML' }));
  expect(dialog.getByRole('status').textContent).toContain('Try again');

  await download('HTML');
  expect(dialog.getByRole('status').textContent).toContain('team-base-2026-12-26.html');
});
