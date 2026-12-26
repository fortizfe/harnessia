import { expect, it } from 'vitest';
import { planToggle } from './planToggle';

it('only touches the settings of the user in that repository', () => {
  expect(planToggle('tools@market', 'disable', '/app')).toEqual({
    command: [
      'claude',
      'plugin',
      'disable',
      'tools@market',
      '--scope',
      'local',
      '--json',
    ],
    folder: '/app',
  });
});

it.each(['--all', 'tools', 'a@b; rm', '-a@b'])('refuses the name %s', (name) => {
  expect(planToggle(name, 'enable', '/app')).toBeUndefined();
});
