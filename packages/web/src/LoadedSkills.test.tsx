// @vitest-environment jsdom
import type { Agent, LoadedSkill, Skill } from '@harnessia/core';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { LoadedSkills } from './LoadedSkills';

afterEach(cleanup);

const one = (skill: string, more: Partial<LoadedSkill> = {}): LoadedSkill => ({
  skill,
  agent: 'claude-code',
  scope: 'personal',
  state: 'on',
  ...more,
});

const agents: Agent[] = [
  { id: 'claude-code', name: 'Claude Code', isConfigured: true, hasUsage: false },
  { id: 'codex', name: 'Codex', isConfigured: false, hasUsage: false },
  { id: 'cursor', name: 'Cursor', isConfigured: false, hasUsage: false },
];

/** The part of an id before the dash is the name; the rest, its content. */
function show(...loaded: LoadedSkill[]) {
  const skills = new Map(
    loaded.map(({ skill }) => {
      const [name, content] = skill.split('-');
      return [skill, { id: skill, name: `the ${name}`, content } as Skill];
    }),
  );
  render(
    <LoadedSkills
      repository="app"
      agents={agents}
      loaded={loaded}
      skills={skills}
      onRescan={async () => {}}
    />,
  );
}

const rows = async (group: RegExp) => {
  await userEvent.click(screen.getByText(group));
  const [, ...body] = screen.getAllByRole('row');
  // Without the buttons, which have their own tests.
  return body.map(({ textContent }) => textContent?.replace(/Turn off the \w/g, ''));
};

it('groups the skills by scope, with the total', async () => {
  show(
    one('a'),
    one('b', { scope: 'project', folder: 'packages/web' }),
    one('c', { scope: 'plugin', plugin: 'tools@market', state: 'off', decidedBy: '/s' }),
  );

  expect(screen.getByText(/^3 skills, 1 off\./)).toBeDefined();
  expect(screen.getByText(/^Personal \(1\)/)).toBeDefined();
  expect(screen.getByText(/^This project \(1\)/)).toBeDefined();
  expect(screen.getByText(/^Plugins \(1\)/)).toBeDefined();
  expect(screen.getByText('Only in packages/web')).toBeDefined();
  expect(screen.getByText('tools@market')).toBeDefined();
  expect(screen.getByText('Off · /s')).toBeDefined();
});

it.each([
  ['on', undefined, 'On'],
  ['name-only', undefined, 'Only its name'],
  ['user-invocable-only', undefined, 'Only when you call it'],
  [undefined, '/s', 'State not known'],
  [undefined, undefined, 'Installed'],
] as const)(
  'says in words when the state is %s (%s)',
  async (state, decidedBy, label) => {
    show(one('a', { state, decidedBy }));
    await userEvent.click(screen.getByText(/^Personal/));
    expect(screen.getByRole('cell').firstChild?.textContent).toBe(label);
  },
);

it('gives a column to each agent that is set up or has skills here', async () => {
  show(one('a'), one('b', { agent: 'codex', state: undefined }));

  expect(await rows(/^Personal \(2\)/)).toEqual([
    'the aOn–Not installed',
    'the b–Not installedInstalled',
  ]);
  const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
  expect(headers).toEqual(['Skill', 'Claude Code', 'Codex']);
});

it('puts copies in one row, unless they are different', async () => {
  const codex = { agent: 'codex', state: undefined };
  show(one('a-1'), one('a-1', codex), one('b-1'), one('b-2', codex));

  expect(await rows(/^Personal \(3\)/)).toEqual([
    'the aOnInstalled',
    'the bAnother copy is differentOn–Not installed',
    'the bAnother copy is different–Not installedInstalled',
  ]);
});

it('counts once a skill installed twice', () => {
  show(one('a'), one('a', { scope: 'project' }));
  expect(screen.getByText(/^1 skill\./)).toBeDefined();
});

it('says that nothing is loaded', () => {
  show();
  expect(screen.getByText(/^No skills\./)).toBeDefined();
});
