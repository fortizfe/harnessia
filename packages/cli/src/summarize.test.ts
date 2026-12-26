import type { ScanResult } from '@harnessia/core';
import { expect, it } from 'vitest';
import { summarize } from './summarize';

const skill = (id: string, tokens: number, uses = 0) => ({
  id,
  name: id,
  summary: 'SECRET',
  realPath: `/Users/somebody/${id}`,
  installations: [{ path: `/Users/somebody/${id}`, agent: 'claude', scope: 'personal' }],
  tokens: { listed: tokens, name: 1 },
  ...(uses && { usage: { count: uses, lastUsed: '2026-12-01T10:00:00Z' } }),
});
const load = (id: string, tokens: number) => ({
  skill: id,
  agent: 'claude',
  scope: 'personal',
  state: tokens ? 'on' : 'off',
  tokens,
});
const scanOf = (changes: object = {}) =>
  ({
    agents: [
      { id: 'claude', name: 'Claude Code', isConfigured: true, hasUsage: true },
      { id: 'codex', name: 'Codex', isConfigured: true, hasUsage: false },
      { id: 'cursor', name: 'Cursor', isConfigured: false, hasUsage: false },
    ],
    skills: [
      skill('used', 10, 3),
      skill('small', 20),
      skill('big', 50),
      skill('off', 90),
    ],
    warnings: [],
    folders: [{ path: '/Users/somebody/code' }],
    repositories: [
      {
        name: 'you/app',
        path: '/Users/somebody/code/app',
        url: 'https://user:SECRET@github.com/you/app',
        loaded: [load('used', 10), load('small', 20), load('off', 0)],
      },
      {
        name: 'somebody',
        path: '/Users/somebody',
        loaded: [load('used', 10), load('small', 20), load('big', 50)],
      },
    ],
    availableSkills: [],
    ...changes,
  }) as unknown as ScanResult;

it('has each skill without uses once, and the total of each repository', () => {
  const report = summarize(scanOf(), '2026-12-26T10:00:00Z');

  expect(report).toEqual({
    scannedAt: '2026-12-26T10:00:00Z',
    skills: 4,
    folders: 1,
    hasUsage: true,
    unused: [
      { name: 'big', tokens: 50, repositories: 1 },
      { name: 'small', tokens: 20, repositories: 2 },
    ],
    repositories: [
      { name: 'Home folder', tokens: 80, unused: 70 },
      { name: 'you/app', tokens: 30, unused: 20 },
    ],
    repeated: [],
    unmeasured: ['Codex'],
    unread: 0,
  });
  expect(JSON.stringify(report)).not.toMatch(/somebody|SECRET/);
});

it('does not say that a skill is not used when nobody counts the uses', () => {
  const [claude] = scanOf().agents;
  const report = summarize(scanOf({ agents: [{ ...claude, hasUsage: false }] }), '');

  expect(report.hasUsage).toBe(false);
  expect(report.unused).toEqual([]);
  expect(report.repositories[0]).toEqual({ name: 'Home folder', tokens: 80 });
});

it('takes what is repeated, and only counts what could not be read', () => {
  const warnings = [
    { kind: 'duplicate-name', paths: ['/Users/somebody/a'], message: 'Two are "a"' },
    { kind: 'plugin-versions', paths: [], message: 'The plugin "b" is twice' },
    { kind: 'unreadable', paths: ['/Users/somebody/c'], message: 'SECRET' },
  ];
  const report = summarize(scanOf({ warnings }), '');

  expect(report.repeated).toEqual(['Two are "a"', 'The plugin "b" is twice']);
  expect(report.unread).toBe(1);
  expect(JSON.stringify(report)).not.toMatch(/somebody|SECRET/);
});
