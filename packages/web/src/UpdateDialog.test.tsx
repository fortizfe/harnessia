// @vitest-environment jsdom
import type { ScanReport, StepResult, Warning } from '@harnessia/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';

const conflict = (id: string, old = '1.0.0'): Warning => ({
  kind: 'plugin-versions',
  paths: ['/1/a', '/2/a'],
  message: 'The plugin "p@m" is installed in 2 versions',
  plugin: {
    name: 'p@m',
    copies: [{ version: '2.0.0' }, { version: old, project: '/code/app' }],
    skills: ['a'],
    update: {
      id,
      steps: [
        { command: ['claude', 'refresh'] },
        { command: ['claude', 'update', 'user'] },
        { command: ['claude', 'update', 'project'], folder: '/code/app' },
      ],
    },
  },
});
const done = (message: string): StepResult => ({ ok: true, message });

let warnings: Warning[];
let asked: string[];
/** Sends lines of the answer to the update. */
let answer: ReadableStreamDefaultController<Uint8Array>;
let refuse: Response | undefined;

beforeEach(() => {
  window.location.hash = 'key';
  warnings = [conflict('one')];
  asked = [];
  refuse = undefined;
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
    vi.fn(async (url: string) => {
      if (url === '/api/scan') {
        const report: ScanReport = {
          scannedAt: '2026-12-26T12:00:00.000Z',
          agents: [],
          folders: [],
          warnings,
          skills: [],
          availableSkills: [],
          repositories: [],
        };
        return Response.json(report);
      }
      asked.push(url);
      if (refuse) return refuse;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          answer = controller;
        },
      });
      return new Response(body);
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const say = (...results: StepResult[]) =>
  answer.enqueue(
    new TextEncoder().encode(results.map((one) => `${JSON.stringify(one)}\n`).join('')),
  );
const button = (name: string) => screen.findByRole('button', { name });
const status = () => screen.getByRole('status', { name: 'Update' }).textContent;

async function open() {
  render(<App />);
  await userEvent.click(await screen.findByText(/^Warnings/));
  await userEvent.click(await button('Update all copies of p@m'));
  return within(await screen.findByRole('dialog', { name: 'Update p@m' }));
}

it('shows the commands and runs nothing until it is confirmed', async () => {
  const dialog = await open();

  expect(dialog.getAllByRole('listitem').map((one) => one.textContent)).toEqual([
    'claude refresh',
    'claude update user',
    'claude update projectIn /code/app',
  ]);
  expect(dialog.getByText(/use the network and change your Claude/)).toBeDefined();

  await userEvent.click(await button('Cancel'));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(asked).toEqual([]);
});

it('tells the progress and the result, that stays when the warning goes away', async () => {
  const dialog = await open();
  await userEvent.click(await button('Update'));
  await waitFor(() => expect(asked).toEqual(['/api/plugins/one/update']));
  expect(status()).toBe('Running 1 of 3');
  expect(dialog.queryByRole('button')).toBeNull();

  say(done('Done'));
  await waitFor(() => expect(status()).toBe('Running 2 of 3'));

  warnings = [];
  say(done('Already in the last version, 2.0.0'), done('Updated from 1.0.0 to 2.0.0'));
  answer.close();
  await waitFor(() => expect(status()).toBe('Every copy is in the same version'));
  expect(dialog.getByText(/Updated from 1.0.0 to 2.0.0/)).toBeDefined();
  expect(dialog.getByText(/Restart Claude Code/)).toBeDefined();
  expect(screen.queryByText(/^Warnings/)).toBeNull();
  expect(screen.queryByRole('button', { name: /try again/ })).toBeNull();

  await userEvent.click(await button('Close'));
  expect(document.activeElement?.textContent).toContain('Search folders');
});

it('says what failed and lets try again with the commands of now', async () => {
  const dialog = await open();
  await userEvent.click(await button('Update'));
  await waitFor(() => expect(asked).toHaveLength(1));
  warnings = [conflict('two', '1.1.0')];
  say(done('Done'), done('x'), { ok: false, message: 'Not <b>there' });
  answer.close();

  await waitFor(() => expect(status()).toBe('1 of 3 commands failed'));
  expect(dialog.getByText('Failed: Not <b>there')).toBeDefined();

  await userEvent.click(await button('Review and try again'));
  expect(dialog.queryByText(/Failed/)).toBeNull();
  await userEvent.click(await button('Update'));
  await waitFor(() => expect(asked[1]).toBe('/api/plugins/two/update'));
});

it('says so when the versions are still different', async () => {
  await open();
  await userEvent.click(await button('Update'));
  await waitFor(() => expect(asked).toHaveLength(1));
  say(done('a'), done('b'), done('c'));
  answer.close();

  await waitFor(() => expect(status()).toContain('still in different versions'));
});

it('gives the reason when the server refuses or stops halfway', async () => {
  refuse = Response.json({ error: 'Another update is under way.' }, { status: 409 });
  await open();
  await userEvent.click(await button('Update'));
  await waitFor(() => expect(status()).toBe('Another update is under way.'));

  refuse = undefined;
  await userEvent.click(await button('Review and try again'));
  await userEvent.click(await button('Update'));
  await waitFor(() => expect(asked).toHaveLength(2));
  say(done('a'));
  answer.error(new Error('x'));
  await waitFor(() => expect(status()).toContain('stopped halfway'));
});
