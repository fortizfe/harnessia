import type { RemoteCheck, Repository } from '@harnessia/core';
import { expect, it } from 'vitest';
import { needsAttention } from './needsAttention';

const repository = (modified?: boolean): Repository => ({
  id: 'a',
  name: 'a',
  path: '/a',
  state: { modified },
  skills: [],
});
const checked = (status: RemoteCheck['status']) => ({
  result: { status, checkedAt: '' },
  at: '',
});

it.each([
  ['uncommitted changes', repository(true), undefined, true],
  ['nothing pending', repository(false), undefined, false],
  ['changes that could not be read', repository(), undefined, false],
  ['updates', repository(false), checked('updates'), true],
  ['a remote that does not answer', repository(false), checked('unreachable'), true],
  ['a failed check', repository(false), { error: 'x', at: '' }, true],
  ['up to date', repository(false), checked('up-to-date'), false],
  ['not comparable', repository(false), checked('not-comparable'), false],
  ['a check under way', repository(false), { pending: 'checking' as const }, false],
  ['unreadable', { ...repository(), state: undefined }, undefined, false],
])('%s', (_, one, check, expected) => {
  expect(needsAttention(one, check)).toBe(expected);
});
