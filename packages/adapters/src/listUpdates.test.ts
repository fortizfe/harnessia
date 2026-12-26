import type { PartState } from '@harnessia/core';
import { expect, it } from 'vitest';
import { listUpdates } from './listUpdates';
import type { Part } from './Part';

const outdated = { installed: 'a', expected: 'b' };
const parts: Part[] = ['one', 'two', 'three', 'four'].map((name) => ({
  id: `skill ${name}`,
  kind: 'skill',
  name,
  reference: `you/base/skills/${name}#b`,
}));
const servers: Part[] = ['docs', 'files', 'mine'].map((name) => ({
  id: `server ${name}`,
  kind: 'server',
  name,
  server: ['--mcp', name],
}));
const whole: Part = {
  id: 'base',
  kind: 'package',
  name: 'base',
  reference: 'you/base#b',
};

it('offers what is missing or old, but nothing changed by hand', () => {
  const states: PartState[] = [
    { part: 'skill one', isMissing: true },
    { part: 'skill two', outdated, modified: ['x'] },
    { part: 'skill three', modified: ['x'] },
    { part: 'skill four', unknown: 'x' },
    { part: 'server docs', isMissing: true },
    { part: 'server files', outdated },
    { part: 'server mine', isMissing: true },
  ];

  const updates = listUpdates([...parts, ...servers], states, { mine: {} });

  expect(updates.map(({ name, reason }) => [name, reason])).toEqual([
    ['one', undefined],
    ['two', expect.stringContaining('by hand')],
    ['docs', undefined],
    ['files', expect.stringContaining('does not replace')],
    ['mine', expect.stringContaining('already there')],
  ]);
  // Nothing refused can end in a command.
  expect(updates.filter(({ reason }) => reason).some((one) => one.reference)).toBe(false);
  expect(updates.filter(({ reason }) => reason).some((one) => one.server)).toBe(false);
});

it('offers the whole base to who has it so', () => {
  const states: PartState[] = [
    { part: 'skill one', outdated },
    { part: 'skill two', isMissing: true },
  ];

  expect(listUpdates(parts, states, {}, whole)).toEqual([whole]);
  expect(listUpdates(parts, [{ part: 'skill one' }], {}, whole)).toEqual([]);
  // APM would refuse all of it.
  const modified = [...states, { part: 'skill three', modified: ['x'] }];
  expect(listUpdates(parts, modified, {}, whole)).toEqual([
    { id: 'base', kind: 'package', name: 'base', reason: expect.any(String) },
  ]);
});
