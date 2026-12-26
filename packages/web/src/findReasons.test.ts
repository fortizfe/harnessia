import type { RemoteCheck, Repository } from '@harnessia/core';
import { expect, it } from 'vitest';
import { findReasons } from './findReasons';

const repository = (modified?: boolean): Repository => ({
  id: 'a',
  name: 'a',
  path: '/a',
  state: {
    modified,
    ...(modified && { changes: { total: 1, files: [{ path: 'a', status: 'new' }] } }),
  },
  skills: [],
  loaded: [],
  harness: { isStarted: false, plugins: [], instructions: [], servers: [], hooks: [] },
});
const checked = (status: RemoteCheck['status']) => ({
  result: { status, checkedAt: '' },
  at: '',
});

it.each([
  ['uncommitted changes', repository(true), undefined, ['changes']],
  ['nothing pending', repository(false), undefined, []],
  ['changes that could not be read', repository(), undefined, []],
  ['updates', repository(false), checked('updates'), ['updates']],
  [
    'a remote that does not answer',
    repository(false),
    checked('unreachable'),
    ['unreachable'],
  ],
  ['a failed check', repository(false), { error: 'x', at: '' }, ['failed']],
  ['up to date', repository(false), checked('up-to-date'), []],
  ['not comparable', repository(false), checked('not-comparable'), []],
  ['changes and updates', repository(true), checked('updates'), ['changes', 'updates']],
  ['a check under way', repository(false), { pending: 'checking' as const }, []],
  ['unreadable', { ...repository(), state: undefined }, undefined, []],
])('%s', (_, one, check, expected) => {
  expect(findReasons(one, check)).toEqual(expected);
});
