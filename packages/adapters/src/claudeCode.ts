import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { AgentAdapter } from '@harnessia/core';

export const claudeCode: AgentAdapter = {
  id: 'claude-code',
  async locate() {
    const configDir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
    return [
      { path: join(resolve(configDir), 'skills'), scope: 'personal', skip: ['synced'] },
    ];
  },
};
