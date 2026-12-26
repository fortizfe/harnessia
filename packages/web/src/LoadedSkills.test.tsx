// @vitest-environment jsdom
import type { LoadedSkill, Skill } from '@harnessia/core';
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

function show(...loaded: LoadedSkill[]) {
  const skills = new Map(
    loaded.map(({ skill }) => [skill, { id: skill, name: `the ${skill}` } as Skill]),
  );
  render(<LoadedSkills loaded={loaded} skills={skills} />);
}

const item = async (group: RegExp, name: string) => {
  await userEvent.click(screen.getByText(group));
  return screen.getByRole('link', { name }).closest('li')?.textContent;
};

it('groups the skills by scope, with the total', async () => {
  show(
    one('a'),
    one('b', { scope: 'project', folder: 'packages/web' }),
    one('c', { scope: 'plugin', plugin: 'tools@market', state: 'off', decidedBy: '/s' }),
  );

  expect(screen.getByText(/^3 skills, 1 off\./)).toBeDefined();
  expect(await item(/^Personal \(1\)/, 'the a')).toBe('the a');
  expect(await item(/^This project \(1\)/, 'the b')).toContain('Only in packages/web');
  const inPlugin = await item(/^Plugins \(1\)/, 'the c');
  expect(inPlugin).toContain('tools@market');
  expect(inPlugin).toContain('Off · /s');
});

it.each([
  ['name-only', 'Only its name'],
  ['user-invocable-only', 'Only when you call it'],
  [undefined, 'State not known'],
] as const)('says in words when the state is %s', async (state, label) => {
  show(one('a', { state }));
  expect(await item(/^Personal/, 'the a')).toContain(label);
});

it('counts once a skill installed twice', () => {
  show(one('a'), one('a', { scope: 'project' }));
  expect(screen.getByText(/^1 skill\./)).toBeDefined();
});

it('says that nothing is loaded', () => {
  show();
  expect(screen.getByText(/^No skills\./)).toBeDefined();
});
