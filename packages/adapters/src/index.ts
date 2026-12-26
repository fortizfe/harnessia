import type { AgentAdapter } from '@harnessia/core';
import { claudeCode } from './claudeCode';

export { planUpdate } from './planUpdate';
export { runUpdate } from './runUpdate';

export const adapters: AgentAdapter[] = [claudeCode];
