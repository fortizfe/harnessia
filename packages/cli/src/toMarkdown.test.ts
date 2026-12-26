import type { HarnessChanges } from '@harnessia/adapters';
import { expect, it } from 'vitest';
import { toMarkdown } from './toMarkdown';

const nothing: HarnessChanges = {
  from: 'a',
  to: 'b',
  skills: [],
  tokens: 0,
  instructions: [],
  servers: [],
  hooks: [],
  plugins: [],
  permissions: false,
  unread: [],
};

it('says it in one line when nothing changes', () => {
  expect(toMarkdown(nothing)).toBe('Nothing changes for agents.\n');
});

it('has only what changes, with what it means', () => {
  const text = toMarkdown({
    ...nothing,
    skills: [
      { name: 'review', folder: '.claude/skills/review', change: 'added' },
      { name: 'old', folder: '.claude/skills/old', change: 'removed' },
    ],
    tokens: 1200,
    instructions: [{ path: 'CLAUDE.md', change: 'changed', bytes: -300 }],
    servers: [{ name: 'db', type: 'stdio', change: 'added' }],
    hooks: [{ event: 'Stop', change: 'changed' }],
    plugins: [{ name: 'a@m', isOn: true }, { name: 'b@m' }],
    permissions: true,
    unread: ['.x'],
  });

  expect(text).toBe(`## What changes for agents

### Skills

- Added \`review\` in \`.claude/skills/review\`
- Removed \`old\` in \`.claude/skills/old\`

Claude Code: **+1,200 tokens** in every session. It is an estimate.

### Instructions

- Changed \`CLAUDE.md\` (-300 bytes)

### MCP servers

- Added \`db\` (stdio)

### Hooks

- Changed those of \`Stop\`

> [!WARNING]
> \`claude -p\`, as in CI, starts the MCP servers and hooks of the repository without asking.

### Plugins

- Turned on \`a@m\`
- No longer set \`b@m\`

### Permissions

Those of Claude Code are different. Look at \`.claude/settings.json\`.

### Not compared

In one of the commits, these are not valid or lead out of the repository:

- \`.x\`
`);
});

it('only warns about what may start, and says when the tokens are not known', () => {
  const { tokens: _, ...unknown } = nothing;
  const text = toMarkdown({
    ...unknown,
    skills: [{ name: 'x', folder: 'x', change: 'changed' }],
    servers: [{ name: 'db', change: 'removed' }],
  });

  expect(text).not.toContain('WARNING');
  expect(text).toContain('Its cost is not known');
});

it('writes names as text, whatever they have', () => {
  const name = '@you `x` <img src=x>\n# Title [a](http://b) \u202e';
  const text = toMarkdown({
    ...nothing,
    servers: [
      { name, change: 'added' },
      { name: '`', change: 'added' },
    ],
  });

  expect(text).toContain('- Added ``@you `x` <img src=x> # Title [a](http://b)``\n');
  expect(text).toContain('- Added `` ` ``\n');
});
