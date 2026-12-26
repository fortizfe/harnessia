// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { WarningList } from './WarningList';

afterEach(cleanup);

it('explains the versions of a plugin instead of listing its folders', () => {
  render(
    <WarningList
      warnings={[
        {
          kind: 'plugin-versions',
          paths: ['/cache/4/a', '/cache/5/a'],
          message: 'The plugin "p@m" is installed in 3 versions',
          plugin: {
            name: 'p@m',
            copies: [
              { version: '5.4.0' },
              { version: '4.10.0', project: '/code/<b>app' },
              { project: '/code/other' },
            ],
            skills: ['a', 'b'],
          },
        },
        { kind: 'duplicate-name', paths: ['/one', '/two'], message: 'Same name' },
      ]}
      onRescan={async () => {}}
    />,
  );

  expect(screen.getByText('Warnings (2)')).toBeDefined();
  const copies = within(
    screen.getByRole('list', { name: 'Copies of p@m', hidden: true }),
  );
  expect(
    copies.getAllByRole('listitem', { hidden: true }).map((one) => one.textContent),
  ).toEqual([
    '5.4.0 for all your projects',
    '4.10.0 only in /code/<b>app',
    'Unknown version only in /code/other',
  ]);
  expect(screen.getByText('Skills in more than one version: a, b')).toBeDefined();
  expect(screen.queryByText('/cache/4/a')).toBeNull();
  expect(screen.getByText('/one')).toBeDefined();
  // It is not known how to update this one.
  expect(screen.queryByRole('button', { hidden: true })).toBeNull();
});
