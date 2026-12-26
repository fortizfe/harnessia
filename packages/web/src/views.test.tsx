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
  tokens: { listed: 0, name: 0 },
  realPath: `/repo/${name}`,
  installations: [],
  origin: { kind: 'unknown' },
});

const report: ScanReport = {
  scannedAt: '2026-01-01T10:00:00.000Z',
  agents: [],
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
  it('opens on the repositories, and each view has its address', async () => {
    render(<App />);
    expect(current()).toBe('Repositories');
    expect(screen.queryByRole('searchbox')).toBeNull();

    await userEvent.click(await link('Skills'));

    expect(await screen.findByRole('searchbox')).toBeDefined();
    expect(current()).toBe('Skills');
    expect(window.location.hash).toBe('#key/skills');

    await userEvent.click(await link('Repositories'));
    await waitFor(() => expect(current()).toBe('Repositories'));
    expect(window.location.hash).toBe('#key');
  });

  it('shows the folders and the warnings in both views, not over a skill', async () => {
    report.warnings = [{ kind: 'unreadable', paths: ['/x'], message: 'No' }];
    render(<App />);
    expect(await screen.findByText('Warnings (1)')).toBeDefined();
    expect(screen.getByText('Search folders (0)')).toBeDefined();
    await userEvent.click(await link('Skills'));
    await screen.findByRole('searchbox');
    expect(screen.getAllByText('Warnings (1)')).toHaveLength(1);

    window.location.hash = 'key/id-spare';

    await screen.findByRole('heading', { name: 'spare' });
    expect(screen.getByText('Warnings (1)').closest('[hidden]')).not.toBeNull();
  });

  it('opens a skill that is not installed', async () => {
    window.location.hash = 'key/id-spare';
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'spare' })).toBeDefined();
    expect(screen.getByText('Not installed')).toBeDefined();
  });

  it('goes back from a skill to the view it was opened from', async () => {
    window.location.hash = 'key/repo/one';
    render(<App />);
    await screen.findByRole('heading', { name: /repositories/i });

    window.location.hash = 'key/id-spare';

    const back = await link('Back to repositories');
    expect(back.getAttribute('href')).toBe('#key/repo/one');
  });
});
