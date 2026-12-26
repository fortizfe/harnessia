// @vitest-environment jsdom
import type { Skill } from '@harnessia/core';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { SkillCard } from './SkillCard';

afterEach(cleanup);

const show = (values: Partial<Skill>) =>
  render(
    <SkillCard
      skill={{
        id: 'alpha',
        name: 'alpha',
        summary: 's',
        tokens: { listed: 0, name: 0 },
        realPath: '/repo/alpha',
        installations: [{ path: '/skills/alpha', agent: 'a', scope: 'personal' }],
        origin: { kind: 'unknown' },
        ...values,
      }}
    />,
  );

/** What a screen reader gives for a label. */
const valueUnder = (label: string) =>
  screen.getByText(label).nextElementSibling?.textContent;

const hash = '89eaee4d0f2f4dbb9a1c89eaee4d0f2f4dbb9a1c';

describe('SkillCard', () => {
  it('tells a repository apart from a declared or unknown origin', () => {
    show({ origin: { kind: 'repository', name: 'you/repo', path: '/repo' } });
    expect(valueUnder('Repository')).toBe('you/repo');
    cleanup();

    show({ origin: { kind: 'declared', name: 'you/skills', file: '/.skill-lock.json' } });
    expect(valueUnder('Declared in .skill-lock.json')).toBe('you/skills');
    cleanup();

    show({});
    expect(valueUnder('Origin')).toBe('Unknown origin');
  });

  it('says where the version comes from', () => {
    const date = '2026-12-25T12:00:00Z';
    show({ version: { value: hash, source: 'commit', date, modified: true } });
    expect(valueUnder('Version')).toBe('89eaee4 · last commit, 25 Dec 2026 · modified');
    cleanup();

    show({ version: { value: hash, source: 'commit', date, modified: false } });
    expect(valueUnder('Version')).toBe('89eaee4 · last commit, 25 Dec 2026');
    cleanup();

    show({ version: { value: hash, source: 'hash' } });
    expect(valueUnder('Version')).toBe('89eaee4 · content hash');
    cleanup();

    show({ version: { value: '1.0.0-beta.1', source: 'metadata' } });
    expect(valueUnder('Version')).toBe('1.0.0-beta.1 · from metadata');
    cleanup();

    show({ version: { value: '5.4.0', source: 'plugin' } });
    expect(valueUnder('Version')).toBe('5.4.0 · from the plugin');
    cleanup();

    show({});
    expect(valueUnder('Version')).toBe('Cannot be read');
  });

  it('shows every path and the remote on request, with the keyboard', async () => {
    const url = 'https://github.com/you/repo.git';
    show({ origin: { kind: 'repository', name: 'you/repo', path: '/repo', url } });
    expect(screen.getByRole('group')).not.toHaveProperty('open', true);

    // The name first, which opens the detail.
    await userEvent.tab();
    await userEvent.tab();
    expect(document.activeElement?.textContent).toBe('Location of alpha');
    await userEvent.click(document.activeElement as Element);

    expect(screen.getByRole('group')).toHaveProperty('open', true);
    expect(valueUnder('Installed at')).toBe('/skills/alpha personal');
    expect(valueUnder('Real path')).toBe('/repo/alpha');
    expect(valueUnder('Remote')).toBe(url);
  });

  it('names the project and the plugin of each installation', () => {
    const plugin = { name: 'tools@market', version: '1', file: '/f' };
    const base = { path: '/x', agent: 'a' };
    show({
      installations: [
        { ...base, scope: 'personal' },
        { ...base, scope: 'project', project: '/code/app' },
        { ...base, scope: 'plugin', plugin },
        { ...base, scope: 'plugin', plugin, project: 'C:\\code\\web' },
        { ...base, scope: 'synced' },
        { ...base, scope: 'synced', plugin },
      ],
    });

    for (const text of [
      'personal',
      'project · app',
      'plugin · tools@market · user',
      'plugin · tools@market · web',
      'synced',
      'synced · tools@market',
    ]) {
      // On the card and next to its path.
      expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    }
  });
});
