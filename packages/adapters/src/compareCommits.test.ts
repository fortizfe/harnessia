import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { commitAll, git } from '@harnessia/core/testing';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { compareCommits } from './compareCommits';

let repo: string;
beforeEach(async () => {
  repo = await realpath(await mkdtemp(join(tmpdir(), 'harnessia-diff-')));
  git(repo, 'init', '-q');
});
afterEach(() => rm(repo, { recursive: true, force: true }));

async function commit(files: Record<string, unknown>) {
  for (const [path, content] of Object.entries(files)) {
    const file = join(repo, path);
    await mkdir(dirname(file), { recursive: true });
    const text = typeof content === 'string' ? content : JSON.stringify(content);
    if (content === undefined) await rm(file);
    else await writeFile(file, text);
  }
  return commitAll(repo);
}
const skill = (description: string) => `---\ndescription: ${description}\n---\n`;
const compare = async (from: string, to: string) => {
  const found = await compareCommits(repo, from, to);
  if ('problem' in found) throw new Error(found.problem);
  return found;
};

it('says what is added, changed and removed, and never what it runs', async () => {
  const hook = (command: string) => [{ hooks: [{ type: 'command', command }] }];
  const from = await commit({
    '.claude/skills/kept/SKILL.md': skill('Kept'),
    '.claude/skills/edited/SKILL.md': skill('Edited'),
    '.claude/skills/edited/run.sh': 'one',
    '.claude/skills/gone/SKILL.md': skill('x'.repeat(23)),
    'CLAUDE.md': '12345',
    '.mcp.json': {
      mcpServers: {
        same: { command: 'a', args: [] },
        moved: { type: 'http', url: 'https://SECRET.example.com' },
        old: { command: 'SECRET' },
      },
    },
    '.claude/settings.json': {
      hooks: { Stop: hook('SECRET-1'), PreToolUse: hook('same') },
      enabledPlugins: { 'a@m': true, 'b@m': true },
      permissions: { allow: ['Bash(SECRET:*)'] },
    },
  });
  const to = await commit({
    '.claude/skills/edited/run.sh': 'two',
    '.claude/skills/gone/SKILL.md': undefined,
    '.agents/skills/fresh/SKILL.md': skill('Fresh'),
    'packages/api/.claude/skills/deep/SKILL.md': skill('y'.repeat(50)),
    'CLAUDE.md': '123456789',
    'AGENTS.md': 'new',
    '.mcp.json': {
      mcpServers: {
        same: { args: [], command: 'a' },
        moved: { type: 'http', url: 'https://SECRET-2.example.com' },
        db: { command: 'SECRET' },
      },
    },
    '.claude/settings.json': {
      hooks: { Stop: hook('SECRET-2'), PreToolUse: hook('same'), Start: hook('x') },
      enabledPlugins: { 'a@m': true, 'b@m': false, 'c@m': true },
      permissions: { allow: ['Bash(*)'] },
    },
  });

  const found = await compare(from, to);
  expect(found).toEqual({
    from,
    to,
    skills: [
      { name: 'fresh', folder: '.agents/skills/fresh', change: 'added' },
      { name: 'edited', folder: '.claude/skills/edited', change: 'changed' },
      { name: 'gone', folder: '.claude/skills/gone', change: 'removed' },
      { name: 'deep', folder: 'packages/api/.claude/skills/deep', change: 'added' },
    ],
    // (4 + 50) / 2.7 for the new one, and (4 + 23) / 2.7 for the one that is gone.
    tokens: 20 - 10,
    instructions: [
      { path: 'AGENTS.md', change: 'added', bytes: 3 },
      { path: 'CLAUDE.md', change: 'changed', bytes: 4 },
    ],
    servers: [
      { name: 'db', type: 'stdio', change: 'added' },
      { name: 'moved', type: 'http', change: 'changed' },
      { name: 'old', type: 'stdio', change: 'removed' },
    ],
    hooks: [
      { event: 'Start', change: 'added' },
      { event: 'Stop', change: 'changed' },
    ],
    plugins: [
      { name: 'b@m', isOn: false },
      { name: 'c@m', isOn: true },
    ],
    permissions: true,
    unread: [],
  });
  expect(JSON.stringify(found)).not.toContain('SECRET');
});

it('has nothing to say when the harness is the same', async () => {
  const from = await commit({ 'CLAUDE.md': 'x', 'src/a.ts': '1' });
  const to = await commit({ 'src/a.ts': '2', 'docs/SKILL.md': 'Not of an agent' });

  expect(await compare(from, to)).toEqual({
    from,
    to,
    skills: [],
    tokens: 0,
    instructions: [],
    servers: [],
    hooks: [],
    plugins: [],
    permissions: false,
    unread: [],
  });
});

it('counts a skill that the settings turn off', async () => {
  const from = await commit({ '.claude/skills/one/SKILL.md': skill('x'.repeat(24)) });
  const to = await commit({
    '.claude/settings.json': { skillOverrides: { one: 'off' } },
  });

  const { skills, tokens } = await compare(from, to);
  expect(skills).toEqual([
    { name: 'one', folder: '.claude/skills/one', change: 'changed' },
  ]);
  expect(tokens).toBe(-10);
});

it('does not take a damaged file for an empty one, and compares the rest', async () => {
  const from = await commit({
    '.mcp.json': { mcpServers: { db: { command: 'a' } } },
    '.claude/settings.json': { enabledPlugins: { 'a@m': true } },
  });
  const to = await commit({
    '.mcp.json': '{ "mcpServers": SECRET',
    '.claude/settings.json': '[',
    'AGENTS.md': 'new',
  });

  const found = await compare(from, to);
  expect(found).toMatchObject({ servers: [], plugins: [], permissions: false });
  expect(found.tokens).toBeUndefined();
  expect(found.instructions).toHaveLength(1);
  expect(found.unread).toEqual(['.claude/settings.json', '.mcp.json']);
});

it('is quiet about what was already damaged, and says what is damaged now', async () => {
  const from = await commit({ '.mcp.json': '[', '.claude/skills/a/SKILL.md': 'A' });
  const same = await commit({ 'src/a.ts': '1' });
  const to = await commit({ '.claude/skills/a/SKILL.md': '---\nname: [\n---\n' });

  expect((await compare(from, same)).unread).toEqual([]);
  expect((await compare(from, to)).unread).toEqual(['.claude/skills/a/SKILL.md']);
});

it('says which commit is missing', async () => {
  const from = await commit({ 'a.md': 'x' });

  const missing = await compareCommits(repo, from, 'f'.repeat(40));
  expect(missing).toEqual({ problem: expect.stringContaining('f'.repeat(40)) });
});
