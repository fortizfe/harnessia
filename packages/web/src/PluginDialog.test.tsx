// @vitest-environment jsdom
import type { LoadedSkill, PluginState, Skill, SkillState } from '@harnessia/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PluginStates } from './PluginStates';

const step = (action: string) => ({
  command: ['claude', 'plugin', action, 'p@m'],
  folder: '/app',
});
/** The answer to a run, and the state that the next scan finds. */
let result: unknown;
let after: SkillState;
let sent: string[];

beforeEach(() => {
  window.location.hash = 'key';
  result = { ok: true, message: 'Done' };
  after = 'off';
  sent = [];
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
    vi.fn(async (url: string, { method }: RequestInit) => {
      sent.push(`${method} ${url}`);
      return Response.json(
        method === 'POST' ? result : step(url.split('/').at(-1) ?? ''),
      );
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Panel() {
  const [plugins, setPlugins] = useState<PluginState[]>([{ name: 'p@m', state: 'on' }]);
  return (
    <PluginStates
      repository="app"
      plugins={plugins}
      loaded={[
        { skill: 'a', plugin: 'p@m' } as LoadedSkill,
        { skill: 'a2', plugin: 'p@m' } as LoadedSkill,
        { skill: 'b' } as LoadedSkill,
      ]}
      skills={
        new Map([
          ['a', { name: 'brought' } as Skill],
          // Another version, installed for the project.
          ['a2', { name: 'brought' } as Skill],
          ['b', { name: 'mine' } as Skill],
        ])
      }
      onRescan={async () => setPlugins([{ name: 'p@m', state: after }])}
    />
  );
}

async function open() {
  render(<Panel />);
  await userEvent.click(screen.getByText('1 plugin, 1 on'));
  await userEvent.click(screen.getByRole('button', { name: 'Turn off p@m' }));
  return within(screen.getByRole('dialog'));
}
const URL = '/api/repositories/app/plugins/p%40m';

it('shows the command and the skills, runs it and can go back', async () => {
  const dialog = await open();

  expect(await dialog.findByText('claude plugin disable p@m')).toBeDefined();
  expect(dialog.getByText('In /app')).toBeDefined();
  expect(dialog.getByText('Skills that turn off: brought')).toBeDefined();
  expect(sent).toEqual([`GET ${URL}/disable`]);

  await userEvent.click(dialog.getByRole('button', { name: 'Turn off' }));
  const status = dialog.getByRole('status');
  await waitFor(() => expect(status.textContent).toBe('p@m is off in this repository'));
  expect(dialog.getByText(/^Restart Claude Code/)).toBeDefined();

  after = 'on';
  await userEvent.click(dialog.getByRole('button', { name: 'Turn it on again' }));
  expect(await dialog.findByText('claude plugin enable p@m')).toBeDefined();
  await userEvent.click(dialog.getByRole('button', { name: 'Turn on' }));
  await waitFor(() => expect(status.textContent).toBe('p@m is on in this repository'));
  expect(sent.slice(1)).toEqual([
    `POST ${URL}/disable`,
    `GET ${URL}/enable`,
    `POST ${URL}/enable`,
  ]);
});

it('runs nothing when it is cancelled', async () => {
  const dialog = await open();
  await userEvent.click(dialog.getByRole('button', { name: 'Cancel' }));

  expect(screen.queryByRole('dialog')).toBeNull();
  expect(sent).toEqual([`GET ${URL}/disable`]);
});

it.each([
  [{ ok: true, message: 'Done' }, /other settings keep p@m as it was/],
  [{ ok: false, message: 'Claude Code was not found.' }, /^p@m has not changed$/],
  [{ error: 'Another change is under way.' }, /^Another change is under way\.$/],
])('does not say it changed if it did not: %j', async (answer, message) => {
  result = answer;
  after = 'on';
  const dialog = await open();
  await userEvent.click(await dialog.findByRole('button', { name: 'Turn off' }));

  await waitFor(() => expect(dialog.getByRole('status').textContent).toMatch(message));
  // Still there, to copy it.
  expect(dialog.getByText('claude plugin disable p@m')).toBeDefined();
  expect(dialog.queryByRole('button', { name: /again/ })).toBeNull();
  expect(dialog.queryByText(/^Restart/)).toBeNull();
});
