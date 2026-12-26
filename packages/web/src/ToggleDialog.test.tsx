// @vitest-environment jsdom
import type { LoadedSkill, Override, Skill } from '@harnessia/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LoadedSkills } from './LoadedSkills';

const FILE = '/app/.claude/settings.local.json';
const loaded = (skill: string, more: Partial<LoadedSkill> = {}): LoadedSkill => ({
  skill,
  agent: 'claude-code',
  scope: 'personal',
  state: 'on',
  ...more,
});

let answers: (Override | { error: string })[];
let sent: { url: string; method?: string; body?: unknown }[];
const onRescan = vi.fn(async () => {});

beforeEach(() => {
  window.location.hash = 'key';
  answers = [{ file: FILE, seen: 'one' }];
  sent = [];
  onRescan.mockClear();
  // jsdom does not have them.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, { method, body }: RequestInit) => {
      sent.push({ url, method, body: body && JSON.parse(String(body)) });
      return Response.json(answers.shift());
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open(button: string, ...all: LoadedSkill[]) {
  const skills = new Map(
    all.map(({ skill }) => [skill, { id: skill, name: skill.split('-')[0] } as Skill]),
  );
  render(
    <LoadedSkills
      repository="app"
      agents={[
        { id: 'claude-code', name: 'Claude Code', isConfigured: true, hasUsage: false },
      ]}
      loaded={all}
      skills={skills}
      onRescan={onRescan}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: button, hidden: true }));
  return within(await screen.findByRole('dialog', { name: button }));
}

it('shows the file and the change, writes it once confirmed and undoes it', async () => {
  answers = [
    { file: FILE, value: 'name-only', seen: 'one' },
    { file: FILE, value: 'off', seen: 'two' },
    { file: FILE, value: 'name-only', seen: 'three' },
  ];
  const dialog = await open('Turn off mine', loaded('mine', { state: 'name-only' }));

  expect(await dialog.findByText(FILE)).toBeDefined();
  expect(dialog.getByText('"mine": "name-only"')).toBeDefined();
  expect(dialog.getByText('"mine": "off"')).toBeDefined();
  expect(sent.map(({ method }) => method)).toEqual(['GET']);

  await userEvent.click(dialog.getByRole('button', { name: 'Turn off' }));
  const status = dialog.getByRole('status');
  await waitFor(() => expect(status.textContent).toBe('mine is off in this repository'));
  expect(onRescan).toHaveBeenCalledTimes(1);
  expect(document.activeElement).toBe(dialog.getByRole('heading'));

  await userEvent.click(dialog.getByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(status.textContent).toContain('Undone'));
  expect(onRescan).toHaveBeenCalledTimes(2);
  const url = '/api/repositories/app/skills/mine/override';
  expect(sent.slice(1)).toEqual([
    { url, method: 'PUT', body: { value: 'off', seen: 'one' } },
    { url, method: 'PUT', body: { value: 'name-only', seen: 'two' } },
  ]);
});

it('undoes a new entry by removing it', async () => {
  answers.push({ file: FILE, value: 'on', seen: 'two' }, { file: FILE, seen: 'three' });
  const dialog = await open('Turn on mine', loaded('mine', { state: 'off' }));

  expect(await dialog.findByText('Not in the file')).toBeDefined();
  await userEvent.click(dialog.getByRole('button', { name: 'Turn on' }));
  await userEvent.click(await dialog.findByRole('button', { name: 'Undo' }));

  await waitFor(() => expect(sent[2]?.body).toEqual({ value: null, seen: 'two' }));
});

it('writes nothing when it is cancelled', async () => {
  const dialog = await open('Turn off mine', loaded('mine'));
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));

  expect(screen.queryByRole('dialog')).toBeNull();
  expect(sent).toHaveLength(1);
});

it('says why it was not written, and lets review it again', async () => {
  answers.push({ error: 'The file has changed' }, { file: FILE, seen: 'two' });
  const dialog = await open('Turn off mine', loaded('mine'));
  await userEvent.click(await dialog.findByRole('button', { name: 'Turn off' }));

  await waitFor(() =>
    expect(dialog.getByRole('status').textContent).toBe('The file has changed'),
  );
  expect(dialog.queryByRole('button', { name: 'Undo' })).toBeNull();
  await userEvent.click(dialog.getByRole('button', { name: 'Review again' }));

  expect(await dialog.findByRole('button', { name: 'Turn off' })).toBeDefined();
  expect(dialog.getByRole('status').textContent).toBe('');
});

it('offers nothing to confirm when the file cannot be read', async () => {
  answers = [{ error: 'The file is not valid' }];
  const dialog = await open('Turn off mine', loaded('mine'));

  expect(await dialog.findByText('The file is not valid')).toBeDefined();
  expect(dialog.queryByRole('button', { name: 'Turn off' })).toBeNull();
});

it('names every skill that changes, and the line for .gitignore', async () => {
  answers = [{ file: FILE, seen: 'one', toIgnore: '.claude/settings.local.json' }];
  const dialog = await open(
    'Turn off mine',
    loaded('mine-1'),
    loaded('mine-2', { scope: 'project', folder: 'web', state: undefined }),
    loaded('mine-3', { scope: 'plugin', plugin: 'p@m' }),
    loaded('mine-4', { agent: 'codex', state: undefined }),
  );

  expect(await dialog.findByText('.claude/settings.local.json')).toBeDefined();
  expect(dialog.getAllByRole('listitem').map((one) => one.textContent)).toEqual([
    'mine · personal',
    'mine · project · web',
  ]);
});

it('has no button for what these settings do not rule', async () => {
  await open(
    'Turn off mine',
    loaded('mine'),
    loaded('plugged', { scope: 'plugin', plugin: 'p@m' }),
    loaded('synced', { scope: 'synced' }),
    loaded('other', { agent: 'claude-code', state: undefined }),
  );

  expect(
    screen.getAllByRole('button', { name: /^Turn .+ \w+$/, hidden: true }),
  ).toHaveLength(1);
  expect(screen.getByText(/cannot be turned off one by one/)).toBeDefined();
});
