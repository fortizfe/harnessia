// biome-ignore-all lint/suspicious/noTemplateCurlyInString: APM and the agents read them
import { expect, it } from 'vitest';
import { describeServer } from './describeServer';

it('keeps the command and never a value of a variable', () => {
  const server = {
    command: 'npx',
    args: ['-y', '@example/files', '--root', '.'],
    env: { FILES_KEY: 'do-not-show', HOST: '${MY_HOST}' },
  };

  expect(describeServer('files', server)).toEqual({
    // biome-ignore format: one line reads better
    args: ['--mcp', 'files', '--env', 'FILES_KEY=${FILES_KEY}', '--env', 'HOST=${MY_HOST}', '--', 'npx', '-y', '@example/files', '--root', '.'],
    variables: ['FILES_KEY'],
  });
});

it('replaces the headers that are not only a variable', () => {
  const headers = { Authorization: 'Bearer ${DOCS}', 'X-Api-Key': 'do-not-show' };
  const url = 'https://example.com/mcp';

  expect(describeServer('docs', { type: 'http', url, headers })).toEqual({
    // biome-ignore format: one line reads better
    args: ['--mcp', 'docs', '--transport', 'http', '--url', url, '--header', 'Authorization=Bearer ${DOCS}', '--header', 'X-Api-Key=${X_API_KEY}'],
    variables: ['X_API_KEY'],
  });
});

it.each([
  { command: 'npx', args: ['--api-key', 'x'] },
  { command: 'npx', args: ['ghp0a1b2c3d4e5f6a7b8c9d0'] },
  { type: 'http', url: 'https://example.com/mcp?t=1' },
  { type: 'http', url: 'https://user:pw@example.com/mcp' },
  { type: 'http', url: 'https://example.com/s/a1b2c3d4e5f6a7b8c9d0e1/mcp' },
  { type: 'ws', url: 'wss://example.com' },
  { url: 'https://example.com' },
  { command: 'x', env: { '--force': 'x' } },
  {},
])('does not take one that may have a secret or is not valid: %j', (server) => {
  const found = describeServer('one', server);

  expect(found).toEqual({ reason: expect.any(String) });
  expect(describeServer('--force', { command: 'x' })).toHaveProperty('reason');
});
