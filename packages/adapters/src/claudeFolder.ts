import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/** Where Claude Code keeps what belongs to the user. */
export const claudeFolder = () =>
  resolve(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'));
