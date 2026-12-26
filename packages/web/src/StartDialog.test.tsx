// @vitest-environment jsdom
import type { Repository } from '@harnessia/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { StartHarness } from './StartHarness';

const parts = [
  { id: 'skill a', kind: 'skill', name: 'review' },
  {
    id: 'skill b',
    kind: 'skill',
    name: 'draft',
    reason: 'Its last commit is not pushed.',
  },
  { id: 'server docs', kind: 'server', name: 'docs', note: 'Set DOCS_KEY.' },
];
const plan = {
  id: 'one',
  steps: [{ command: ['apm', 'install', 'a b'] }, { command: ['apm', 'second'] }],
  files: [
    { path: '.claude/skills/review/SKILL.md', state: 'new' },
    { path: '.mcp.json', state: 'changed' },
  ],
  output: '[!] skipped an executable',
};
/** What the server answers to each request, by its method and path. */
let answers: Record<string, () => Response>;
let sent: [string, unknown][];
const lines = (...results: unknown[]) =>
  new Response(results.map((one) => `${JSON.stringify(one)}\n`).join(''));
const done = { ok: true, message: 'Done' };
const URL = '/api/repositories/app/start/model';

beforeEach(() => {
  window.location.hash = 'key';
  sent = [];
  answers = {
    [`GET ${URL}`]: () => Response.json(parts),
    [`POST ${URL}`]: () => Response.json(plan),
    'POST /api/starts/one': () => lines(done, { ...done, files: ['.mcp.json'] }),
  };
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
      sent.push([`${method} ${url}`, body && JSON.parse(String(body))]);
      return answers[`${method} ${url}`]?.();
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Panel() {
  const [isStarted, setIsStarted] = useState(false);
  const repository = (id: string) => ({ id, name: `you/${id}`, harness: { isStarted } });
  return (
    <>
      <h3 id="repository-name" tabIndex={-1}>
        you/app
      </h3>
      <StartHarness
        repository={repository('app') as Repository}
        repositories={[repository('app'), repository('model')] as Repository[]}
        agents={[
          { id: 'claude-code', name: 'Claude Code', isConfigured: true, hasUsage: false },
          { id: 'codex', name: 'Codex', isConfigured: false, hasUsage: false },
        ]}
        onRescan={async () => setIsStarted(true)}
      />
    </>
  );
}

async function open() {
  render(<Panel />);
  await userEvent.click(
    screen.getByRole('button', { name: 'Start from another repository' }),
  );
  const dialog = within(screen.getByRole('dialog', { name: 'Start you/app' }));
  await userEvent.selectOptions(dialog.getByLabelText('Take from'), 'you/model');
  return dialog;
}

async function review() {
  const dialog = await open();
  await userEvent.click(await dialog.findByRole('checkbox', { name: 'review' }));
  await userEvent.click(dialog.getByRole('button', { name: 'Download and review' }));
  return dialog;
}

it('chooses, reviews and installs, saying what is left to commit', async () => {
  const dialog = await open();

  const box = (name: RegExp) => dialog.getByRole<HTMLInputElement>('checkbox', { name });
  expect((await dialog.findByRole('checkbox', { name: /draft/ })).ariaChecked).toBeNull();
  expect(box(/draft.*not pushed/).disabled).toBe(true);
  expect(box(/review/).checked).toBe(false);
  expect(box(/Claude Code/).checked).toBe(true);
  expect(box(/Codex/).checked).toBe(false);
  const next = dialog.getByRole<HTMLButtonElement>('button', { name: /^Download/ });
  expect(next.disabled).toBe(true);
  expect(dialog.getByText(/APM uses the network/)).toBeDefined();
  await userEvent.click(box(/review/));
  await userEvent.click(box(/docs/));
  await userEvent.click(next);

  expect(await dialog.findByText("apm install 'a b'")).toBeDefined();
  expect(dialog.getByText('.mcp.json')).toBeDefined();
  expect(dialog.getByText('[!] skipped an executable')).toBeDefined();
  expect(sent.at(-1)).toEqual([
    `POST ${URL}`,
    { parts: ['skill a', 'server docs'], agents: ['claude-code'] },
  ]);

  await userEvent.click(dialog.getByRole('button', { name: 'Install' }));
  const status = dialog.getByRole('status');
  await waitFor(() => expect(status.textContent).toBe('you/app has its harness'));
  expect(dialog.getByText(/not committed/)).toBeDefined();
  expect(dialog.getByText('.mcp.json')).toBeDefined();
  // It is started: there is no button to go back to.
  await userEvent.click(dialog.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('button')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'you/app' }));
});

it('does not install over what is already there', async () => {
  const files = [{ path: '.claude/skills/review/SKILL.md', state: 'taken' }];
  answers[`POST ${URL}`] = () => Response.json({ ...plan, files });
  const dialog = await review();

  expect(await dialog.findByText('Already there')).toBeDefined();
  expect(dialog.queryByRole('button', { name: 'Install' })).toBeNull();
  await userEvent.click(dialog.getByRole('button', { name: 'Back' }));
  const box = dialog.getByRole<HTMLInputElement>('checkbox', { name: 'review' });
  expect(box.checked).toBe(true);
});

it('explains a review that fails, with what APM says', async () => {
  answers[`POST ${URL}`] = () =>
    Response.json({ error: 'Blocked', output: 'critical finding' }, { status: 422 });
  const dialog = await review();

  await waitFor(() => expect(dialog.getByRole('status').textContent).toBe('Blocked'));
  expect(dialog.getByText('critical finding')).toBeDefined();
  expect(dialog.getByRole('button', { name: 'Download and review' })).toBeDefined();
});

it('says what a failure left, and tries again', async () => {
  const failed = { ok: false, message: 'No network' };
  const last = { ok: false, message: 'Not run', files: ['.mcp.json'] };
  answers['POST /api/starts/one'] = () => lines(failed, last);
  const dialog = await review();
  await userEvent.click(await dialog.findByRole('button', { name: 'Install' }));

  const status = dialog.getByRole('status');
  await waitFor(() => expect(status.textContent).toBe('It could not be completed'));
  expect(dialog.getByText('Failed: No network')).toBeDefined();
  expect(dialog.getByText('.mcp.json')).toBeDefined();

  answers['POST /api/starts/one'] = () => lines(done, done);
  await userEvent.click(dialog.getByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(status.textContent).toBe('you/app has its harness'));
});

it('links to the installation of APM when it is missing', async () => {
  answers[`GET ${URL}`] = () =>
    Response.json({ error: 'APM is not installed' }, { status: 422 });
  const dialog = await open();

  expect(await dialog.findByText('APM is not installed')).toBeDefined();
  expect(dialog.getByRole('link', { name: 'How to install APM' })).toBeDefined();
  expect(dialog.queryByRole('checkbox')).toBeNull();
});
