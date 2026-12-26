import type { AgentAdapter } from '@harnessia/core';
import { claudeCode } from './claudeCode';
import { otherAgents } from './otherAgents';

export { addBase } from './addBase';
export { chooseBase } from './chooseBase';
export { type Change, compareCommits, type HarnessChanges } from './compareCommits';
export { excludeProject } from './excludeProject';
export { overrides } from './overrides';
export { planToggle } from './planToggle';
export { planUpdate } from './planUpdate';
export { runUpdate } from './runUpdate';
export { starter } from './starter';

export const adapters: AgentAdapter[] = [claudeCode, ...otherAgents];
