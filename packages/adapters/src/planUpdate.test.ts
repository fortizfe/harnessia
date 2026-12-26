import { expect, it } from 'vitest';
import { planUpdate } from './planUpdate';

const user = { version: '2', scope: 'user' };

it('refreshes the marketplace and updates each copy where it is installed', () => {
  const copies = [
    user,
    { version: '1', scope: 'project', project: '/code/app' },
    { version: '1', scope: 'local', project: '/code/other' },
  ];
  const update = ['claude', 'plugin', 'update', 'tools@market', '--scope'];

  expect(planUpdate('tools@market', copies)).toEqual([
    { command: ['claude', 'plugin', 'marketplace', 'update', 'market', '--json'] },
    { command: [...update, 'user', '--json'] },
    { command: [...update, 'project', '--json'], folder: '/code/app' },
    { command: [...update, 'local', '--json'], folder: '/code/other' },
  ]);
});

it.each([
  'tools',
  'tools@',
  '--all@market',
  'tools@-x',
  'a b@market',
  'tools@market;rm',
  'tools@$(id)',
  'tools@market\nx',
])('has no plan for a plugin named %j', (name) => {
  expect(planUpdate(name, [user])).toBeUndefined();
});

it('has no plan when it is not known how a copy was installed', () => {
  expect(planUpdate('tools@market', [user, { version: '1' }])).toBeUndefined();
  expect(planUpdate('tools@market', [{ scope: '--yes' }])).toBeUndefined();
});
