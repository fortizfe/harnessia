import type { AgentAdapter } from '@harnessia/core';
import { claudeCode } from './claudeCode';
import { otherAgents } from './otherAgents';

export { overrides } from './overrides';
export { planUpdate } from './planUpdate';
export { runUpdate } from './runUpdate';

export const adapters: AgentAdapter[] = [claudeCode, ...otherAgents];
