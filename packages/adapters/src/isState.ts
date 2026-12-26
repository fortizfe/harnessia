import type { SkillState } from '@harnessia/core';

const STATES = new Set<unknown>(['on', 'name-only', 'user-invocable-only', 'off']);

export const isState = (value: unknown): value is SkillState => STATES.has(value);
