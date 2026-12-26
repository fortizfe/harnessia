import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scan } from '@harnessia/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { claudeCode } from './claudeCode';

let home: string;

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'harnessia-usage-'));
  vi.stubEnv('HOME', home);
  vi.stubEnv('USERPROFILE', home);
  vi.stubEnv('CLAUDE_CONFIG_DIR', undefined);
  for (const name of ['review', 'spare']) {
    const folder = join(home, '.claude', 'skills', name);
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, 'SKILL.md'), 'Do it');
  }
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

const save = (content: unknown, file = join(home, '.claude.json')) =>
  writeFile(file, typeof content === 'string' ? content : JSON.stringify(content));

async function usage() {
  const result = await scan([claudeCode]);
  return {
    result,
    has: result.agents[0]?.hasUsage,
    skills: result.skills.map(({ name, usage }) => [name, usage]),
  };
}

it('says how many times each skill was used and when, and nothing else', async () => {
  await save({
    oauthAccount: { emailAddress: 'secret@example.com' },
    projects: { '/secret/project': { history: ['secret'] } },
    pluginUsage: { 'secret@market': { usageCount: 9, lastUsedAt: 1 } },
    skillUsage: {
      review: { usageCount: 3, lastUsedAt: Date.UTC(2026, 0, 2), other: 'secret' },
      'secret-uninstalled': { usageCount: 1, lastUsedAt: 1 },
    },
  });

  const { result, has, skills } = await usage();

  expect(has).toBe(true);
  expect(skills).toEqual([
    ['review', { count: 3, lastUsed: '2026-01-02T00:00:00.000Z' }],
    ['spare', undefined],
  ]);
  expect(JSON.stringify(result)).not.toContain('secret');
});

it.each([
  ['there is no file', undefined],
  ['it is damaged', '{ "skillUsage": secret'],
  ['it has no usage', { projects: {} }],
  ['its usage has another shape', { skillUsage: ['review'] }],
])('says that there is no data when %s', async (_, content) => {
  if (content) await save(content);

  const { result, has, skills } = await usage();

  expect(has).toBe(false);
  expect(skills).toEqual([
    ['review', undefined],
    ['spare', undefined],
  ]);
  expect(result.warnings).toEqual([]);
});

it.each([
  { usageCount: 'many', lastUsedAt: 1 },
  { usageCount: -1, lastUsedAt: 1 },
  { usageCount: 1, lastUsedAt: 1e300 },
  null,
])('ignores a value that makes no sense: %j', async (value) => {
  await save({ skillUsage: { review: value } });

  expect((await usage()).skills[0]).toEqual(['review', undefined]);
});

it('looks in the folder of CLAUDE_CONFIG_DIR, and for the full name in a plugin', async () => {
  const config = join(home, '.claude');
  vi.stubEnv('CLAUDE_CONFIG_DIR', config);
  const used = { usageCount: 2, lastUsedAt: 0 };
  await save(
    { skillUsage: { review: used, 'tools:x': used } },
    join(config, '.claude.json'),
  );

  expect((await usage()).skills[0]).toMatchObject(['review', { count: 2 }]);
  const usageOf = await claudeCode.readUsage?.();
  const place = { path: '/p/x', agent: 'claude-code', scope: 'plugin' as const };
  expect(usageOf?.('x', { ...place, plugin: { name: 'tools@m', file: '' } })?.count).toBe(
    2,
  );
  expect(
    usageOf?.('x', { ...place, plugin: { name: 'other@m', file: '' } }),
  ).toBeUndefined();
});
