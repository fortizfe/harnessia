import type { Change, HarnessChanges } from '@harnessia/adapters';

const DONE: Record<Change, string> = {
  added: 'Added',
  changed: 'Changed',
  removed: 'Removed',
};

/** As code, a name can have no links, HTML nor mentions. It always stays in one line. */
function code(name: string): string {
  // Characters that are not seen could make it look like another one.
  const text = name.replace(/[\s\p{C}]+/gu, ' ').trim();
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  const isOnEdge = text.startsWith('`') || text.endsWith('`') || text === '';
  return isOnEdge ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
}

const signed = (value: number) =>
  value.toLocaleString('en', { signDisplay: 'exceptZero' });
const list = (items: string[]) => items.map((item) => `- ${item}`).join('\n');

function describeTokens(tokens: number | undefined): string[] {
  if (tokens === undefined)
    return ['Its cost is not known: the settings of Claude Code are not valid.'];
  if (tokens === 0) return [];
  return [
    `Claude Code: **${signed(tokens)} tokens** in every session. It is an estimate.`,
  ];
}

/** For a person to read, in a terminal or in a pull request. */
export function toMarkdown(changes: HarnessChanges): string {
  const { skills, tokens, instructions, servers, hooks, plugins, permissions, unread } =
    changes;
  const parts: string[] = [];
  const add = (title: string, items: string[], ...rest: string[]) => {
    if (items.length) parts.push(`### ${title}`, list(items), ...rest);
  };

  add(
    'Skills',
    skills.map(
      ({ name, folder, change }) => `${DONE[change]} ${code(name)} in ${code(folder)}`,
    ),
    ...describeTokens(tokens),
  );
  add(
    'Instructions',
    instructions.map(
      ({ path, change, bytes }) =>
        `${DONE[change]} ${code(path)} (${signed(bytes)} bytes)`,
    ),
  );
  add(
    'MCP servers',
    servers.map(
      ({ name, type, change }) =>
        `${DONE[change]} ${code(name)}${type ? ` (${type})` : ''}`,
    ),
  );
  add(
    'Hooks',
    hooks.map(({ event, change }) => `${DONE[change]} those of ${code(event)}`),
  );
  if ([...servers, ...hooks].some(({ change }) => change !== 'removed'))
    parts.push(
      '> [!WARNING]\n> `claude -p`, as in CI, starts the MCP servers and hooks of the repository without asking.',
    );
  add(
    'Plugins',
    plugins.map(({ name, isOn }) => {
      const done =
        isOn === undefined ? 'No longer set' : isOn ? 'Turned on' : 'Turned off';
      return `${done} ${code(name)}`;
    }),
  );
  if (permissions)
    parts.push(
      '### Permissions',
      'Those of Claude Code are different. Look at `.claude/settings.json`.',
    );
  if (unread.length)
    parts.push(
      '### Not compared',
      'In one of the commits, these are not valid or lead out of the repository:',
      list(unread.map(code)),
    );

  if (parts.length === 0) return 'Nothing changes for agents.\n';
  return `${['## What changes for agents', ...parts].join('\n\n')}\n`;
}
