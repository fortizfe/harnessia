import type { SkillState, SkillTokens } from './model';

/** What `claude plugin details` 2.1.358 estimates: from 2.5 to 2.8 in 48 skills. */
const CHARACTERS = 2.7;
/** Claude Code cuts the description here. */
const LONGEST = 1536;

/** What a skill adds to every session: its body is only read when it is used. */
export function estimateTokens(name: string, description: string): SkillTokens {
  const count = (length: number) => Math.ceil(length / CHARACTERS);
  return {
    listed: count(name.length + Math.min(description.length, LONGEST)),
    name: count(name.length),
  };
}

/** What is left of it when the skill is not fully on. */
export function tokensIn(state: SkillState, tokens: SkillTokens): number {
  if (state === 'on') return tokens.listed;
  return state === 'name-only' ? tokens.name : 0;
}
