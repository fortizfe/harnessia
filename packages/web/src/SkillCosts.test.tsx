// @vitest-environment jsdom
import type { LoadedSkill, Skill } from '@harnessia/core';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it } from 'vitest';
import { SkillCosts } from './SkillCosts';

afterEach(cleanup);

const now = '2026-03-10T12:00:00Z';
const loaded = (skill: string, tokens?: number, more: Partial<LoadedSkill> = {}) => ({
  skill,
  agent: 'claude-code',
  scope: 'personal' as const,
  state: 'on' as const,
  tokens,
  ...more,
});
const skill = (id: string, count = 0, name = id) =>
  ({
    id,
    name,
    ...(count && { usage: { count, lastUsed: '2026-03-09T12:00:00Z' } }),
  }) as Skill;

function show(items: LoadedSkill[], skills: Skill[], hasUsage = true) {
  const agent = { id: 'claude-code', name: 'Claude Code', isConfigured: true, hasUsage };
  render(
    <SkillCosts
      agents={[agent]}
      loaded={items}
      skills={new Map(skills.map((one) => [one.id, one]))}
      now={now}
    />,
  );
  return screen.getByRole('region', { name: 'What skills cost' });
}

const rows = (region: HTMLElement) =>
  within(region)
    .getAllByRole('row')
    .slice(1)
    .map(({ textContent }) => textContent);

it('gives the total and the heaviest', () => {
  const region = show(
    [
      loaded('a', 100),
      loaded('b', 1000),
      loaded('c', 0),
      loaded('d', 50),
      loaded('e', 70),
    ],
    ['a', 'b', 'c', 'd', 'e'].map((id) => skill(id)),
  );

  expect(region.textContent).toContain('About 1,220 tokens in every session');
  expect(region.textContent).toContain('The heaviest: b (1,000), a (100), e (70)');
});

it('lists cost and use, and sorts them', async () => {
  const region = show(
    [loaded('a', 100), loaded('b', 300), loaded('c', 20)],
    [skill('a', 4), skill('b'), skill('c', 9)],
  );

  expect(rows(region)).toEqual([
    'bCostly and never used300No recorded uses–',
    'a1004yesterday',
    'c209yesterday',
  ]);
  const uses = within(region).getByRole('button', { name: 'Uses' });
  await userEvent.click(uses);
  expect(rows(region).map((row) => row?.[0])).toEqual(['c', 'a', 'b']);
  expect(uses.closest('th')?.getAttribute('aria-sort')).toBe('descending');
  await userEvent.click(uses);
  expect(rows(region).map((row) => row?.[0])).toEqual(['b', 'a', 'c']);
  expect(uses.closest('th')?.getAttribute('aria-sort')).toBe('ascending');
});

it('still gives the cost when there is no usage data', () => {
  const region = show([loaded('a', 100)], [skill('a')], false);

  expect(region.textContent).toContain('There is no usage data');
  expect(region.textContent).not.toContain('never used');
  expect(rows(region)).toEqual(['a100']);
});

it('counts one skill for each name, and the personal one first', () => {
  const region = show(
    [
      loaded('mine', 10),
      loaded('mine', 10, { scope: 'project' }),
      loaded('mine', 10, { scope: 'project', folder: 'web' }),
      loaded('ours', 500, { scope: 'project' }),
      loaded('nested', 30, { scope: 'project', folder: 'web' }),
      loaded('plugged', 40, { scope: 'plugin', plugin: 'p@m' }),
      { ...loaded('codex'), agent: 'codex' },
    ],
    [
      skill('mine', 0, 'x'),
      skill('ours', 0, 'x'),
      skill('nested', 0, 'x'),
      skill('plugged', 0, 'x'),
      skill('codex'),
    ],
  );

  expect(region.textContent).toContain('About 80 tokens');
});

it('says nothing when no skill has a known cost', () => {
  render(<SkillCosts agents={[]} loaded={[]} skills={new Map()} now={now} />);
  expect(screen.queryByRole('region')).toBeNull();
});
