// @vitest-environment jsdom
import type { ScanReport, SkillDocument } from '@harnessia/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const report: ScanReport = {
  scannedAt: '2026-01-01T10:00:00.000Z',
  agents: [],
  folders: [],
  repositories: [],
  availableSkills: [],
  warnings: [],
  skills: ['alpha', 'beta'].map((name) => ({
    id: `id-${name}`,
    name,
    summary: `about ${name}`,
    tokens: { listed: 0, name: 0 },
    realPath: `/repo/${name}`,
    installations: [{ path: `/skills/${name}`, agent: 'a', scope: 'personal' as const }],
    origin: { kind: 'unknown' as const },
  })),
};

const document_: SkillDocument = {
  metadata: 'name: alpha',
  body: '# Usage\n\nRun it.',
  invalidYaml: false,
};

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

let skill: () => Promise<Response>;
let scanned: ScanReport;

beforeEach(() => {
  window.location.hash = 'key/skills';
  scanned = report;
  skill = async () => reply(document_);
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => (url === '/api/scan' ? reply(scanned) : skill())),
  );
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const link = (name: string) => screen.findByRole('link', { name });
const heading = (name: string) => screen.findByRole('heading', { name });
const open = async (name: string) => userEvent.click(await link(name));
const focused = () => document.activeElement?.textContent;

describe('skill detail', () => {
  it('has its own address and shows the whole skill', async () => {
    render(<App />);
    await open('alpha');

    await heading('Usage');
    expect(window.location.hash).toBe('#key/id-alpha');
    expect(focused()).toBe('alpha');
    expect(document.title).toBe('alpha · Harnessia');
    const detail = within(screen.getByRole('article'));
    expect(detail.getByText('name: alpha').tagName).toBe('PRE');
    expect(detail.getByText('Unknown origin')).toBeDefined();
    expect(detail.getByText('/repo/alpha')).toBeDefined();
    expect(detail.getByText('/skills/alpha').textContent).toContain('personal');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(fetch).toHaveBeenCalledWith('/api/skills/id-alpha', expect.anything());
  });

  it('goes back to the same search, position and skill', async () => {
    render(<App />);
    await userEvent.type(await screen.findByRole('searchbox'), 'about');
    vi.stubGlobal('scrollY', 420);
    await open('beta');
    await heading('Usage');

    await userEvent.click(screen.getByRole('link', { name: 'Back to skills' }));

    await waitFor(() => expect(focused()).toBe('beta'));
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('about');
    expect(scrollTo).toHaveBeenLastCalledWith(0, 420);
    expect(document.title).toBe('Harnessia');
  });

  it('opens from its address', async () => {
    window.location.hash = 'key/id-beta';
    render(<App />);

    expect(await heading('beta')).toBeDefined();
  });

  it('says so when there is no such skill, and lets you go back', async () => {
    skill = async () => reply({}, 404);
    render(<App />);
    await link('alpha');
    window.location.hash = 'key/nothing';

    await heading('This skill is no longer there.');
    await userEvent.click(screen.getByRole('link', { name: 'Back to skills' }));
    expect(await link('alpha')).toBeDefined();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('searchbox')),
    );
  });

  it('says so when the file was deleted after the scan', async () => {
    skill = async () => reply({}, 404);
    render(<App />);
    await open('alpha');

    expect(await heading('This skill is no longer there.')).toBeDefined();
  });

  it('warns about invalid YAML and still shows the text', async () => {
    skill = async () => reply({ ...document_, invalidYaml: true });
    render(<App />);
    await open('alpha');

    await heading('Usage');
    expect(screen.getByText('The YAML frontmatter is not valid.')).toBeDefined();
  });

  it('shows as written a document too deep to format', async () => {
    const body = `${'>'.repeat(5000)} x`;
    skill = async () => reply({ ...document_, body });
    // React reports what the boundary catches.
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<App />);
    await open('alpha');

    expect(await screen.findByText(/cannot be formatted/)).toBeDefined();
    expect(screen.getByText(body).tagName).toBe('PRE');
    expect(screen.getByRole('link', { name: 'Back to skills' })).toBeDefined();
    vi.mocked(console.error).mockRestore();
  }, 20000);

  it.each([
    [500, 'could not be read'],
    [401, 'no valid access key'],
  ])('offers to retry after an error %i', async (status, message) => {
    skill = async () => reply({}, status);
    render(<App />);
    await open('alpha');
    expect((await screen.findByRole('alert')).textContent).toContain(message);

    skill = async () => reply(document_);
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await heading('Usage')).toBeDefined();
  });

  it('reads again after a scan, keeping the content and the focus', async () => {
    render(<App />);
    await open('alpha');
    await heading('Usage');
    const refresh = screen.getByRole('button', { name: 'Refresh' });

    skill = async () => {
      throw new TypeError('down');
    };
    scanned = { ...report, scannedAt: '2026-01-01T11:00:00.000Z' };
    await userEvent.click(refresh);

    expect((await screen.findByRole('alert')).textContent).toContain('still running');
    expect(screen.getByRole('heading', { name: 'Usage' })).toBeDefined();
    expect(document.activeElement).toBe(refresh);
  });
});
