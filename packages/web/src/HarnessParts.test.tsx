// @vitest-environment jsdom
import type { Harness } from '@harnessia/core';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { HarnessParts } from './HarnessParts';

afterEach(cleanup);

const agents = [
  { id: 'claude-code', name: 'Claude Code', isConfigured: true, hasUsage: false },
  { id: 'codex', name: 'Codex', isConfigured: true, hasUsage: false },
];

const show = (harness: Partial<Harness>) =>
  render(
    <HarnessParts
      agents={agents}
      root="/code/app"
      harness={{
        isStarted: false,
        plugins: [],
        instructions: [],
        servers: [],
        hooks: [],
        ...harness,
      }}
    />,
  );

const items = (name: string) =>
  [...screen.getByRole('list', { name }).children].map((item) => item.textContent);

it('lists the instructions with their agents and size', () => {
  show({
    instructions: [
      { path: '/code/app/AGENTS.md', size: 900, agents: ['claude-code', 'codex'] },
      { path: '/home/me/.codex/AGENTS.md', size: 2560, agents: ['codex'] },
    ],
  });

  expect(items('Instructions')).toEqual([
    'AGENTS.mdClaude Code, Codex · 900 bytes',
    '/home/me/.codex/AGENTS.mdCodex · 2.5 KB',
  ]);
});

it('lists servers and hooks, with the plugin that brings them', () => {
  show({
    servers: [
      { name: 'db', type: 'stdio', file: '/code/app/.mcp.json' },
      { name: 'web', type: 'http', file: '/p/.mcp.json', plugin: 'tools@m' },
      { name: 'odd', file: '/code/app/.mcp.json' },
    ],
    hooks: [
      { event: 'Stop', count: 1, file: '/code/app/.claude/settings.json' },
      { event: 'PreToolUse', count: 3, file: '/p/hooks.json', plugin: 'tools@m' },
    ],
  });

  expect(items('MCP servers')).toEqual([
    'dbstdio · .mcp.json',
    'webhttp · tools@m',
    'oddconnection not valid · .mcp.json',
  ]);
  expect(items('Hooks')).toEqual([
    'Stop1 hook · .claude/settings.json',
    'PreToolUse3 hooks · tools@m',
  ]);
});

it('says what is empty, and what it does not include', () => {
  show({});

  expect(screen.getByText('No instructions.')).toBeDefined();
  expect(screen.getByText(/^No hooks\./)).toBeDefined();
  const servers = screen.getByRole('region', { name: 'MCP servers' });
  expect(servers.textContent).toContain('No servers.');
  expect(servers.textContent).toContain('claude mcp list');
});
