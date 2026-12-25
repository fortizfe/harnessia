import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { claudeCode } from './claudeCode';

afterEach(() => vi.unstubAllEnvs());

describe('claudeCode', () => {
  it('reads the personal skills of CLAUDE_CONFIG_DIR, leaving synced ones out', async () => {
    vi.stubEnv('CLAUDE_CONFIG_DIR', 'some/config');

    expect(await claudeCode.locate()).toEqual([
      {
        path: join(resolve('some/config'), 'skills'),
        scope: 'personal',
        skip: ['synced'],
      },
    ]);
  });

  it.each([undefined, ''])(
    'defaults to ~/.claude when the variable is %j',
    async (value) => {
      vi.stubEnv('CLAUDE_CONFIG_DIR', value);

      const [root] = await claudeCode.locate();

      expect(root?.path).toBe(join(homedir(), '.claude', 'skills'));
    },
  );
});
