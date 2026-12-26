// @vitest-environment jsdom
import type { ScanReport, Skill } from '@harnessia/core';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const skill = (name: string): Skill => ({
  id: `id-${name}`,
  name,
  summary: '',
  realPath: `/repo/${name}`,
  installations: [],
  origin: { kind: 'unknown' },
});

const report: ScanReport = {
  scannedAt: '2026-01-01T10:00:00.000Z',
  folders: [],
  warnings: [],
  skills: [],
  availableSkills: [skill('spare')],
  repositories: [],
};

beforeEach(() => {
  window.location.hash = 'key';
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json(url === '/api/scan' ? report : { body: 'Text', invalidYaml: false }),
    ),
  );
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const link = (name: string) => screen.findByRole('link', { name });
const current = () => document.querySelector('[aria-current="page"]')?.textContent;

describe('views', () => {
  it('moves between skills and repositories, each with its address', async () => {
    render(<App />);
    expect(current()).toBe('Skills');

    await userEvent.click(await link('Repositories'));

    await waitFor(() => expect(current()).toBe('Repositories'));
    expect(window.location.hash).toBe('#key/repositories');
    expect(screen.queryByRole('searchbox')).toBeNull();

    await userEvent.click(await link('Skills'));
    expect(await screen.findByRole('searchbox')).toBeDefined();
  });

  it('opens a skill that is not installed', async () => {
    window.location.hash = 'key/id-spare';
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'spare' })).toBeDefined();
    expect(screen.getByText('Not installed')).toBeDefined();
  });

  it('goes back from a skill to the view it was opened from', async () => {
    window.location.hash = 'key/repositories';
    render(<App />);
    await screen.findByRole('heading', { name: /repositories/i });

    window.location.hash = 'key/id-spare';

    const back = await link('Back to repositories');
    expect(back.getAttribute('href')).toBe('#key/repositories');
  });
});
