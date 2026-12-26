import type { Agent, LoadedSkill, Skill, Usage } from '@harnessia/core';
import { sum } from './sum';

export interface SkillCost {
  id: string;
  name: string;
  tokens: number;
  usage?: Usage;
  /** Never used, and it takes at least as much as the average. */
  isCostly: boolean;
}

/** Claude Code runs the personal skill when the project has another with its name. */
const FIRST = ['personal', 'project', 'plugin', 'synced'];

/** What each skill takes in every session, the heaviest first. */
export function measureCosts(
  agents: Agent[],
  loaded: LoadedSkill[],
  skills: Map<string, Skill>,
): SkillCost[] {
  const used = new Set(agents.flatMap(({ id, hasUsage }) => (hasUsage ? [id] : [])));
  const ranked = loaded.toSorted(
    (a, b) => FIRST.indexOf(a.scope) - FIRST.indexOf(b.scope),
  );
  const found = new Map<string, Omit<SkillCost, 'isCostly'> & { agent: string }>();
  const seen = new Set<string>();
  for (const { skill: id, agent, tokens, plugin, folder } of ranked) {
    const skill = skills.get(id);
    const key = [agent, plugin, folder, skill?.name].join('\n');
    // One that is off takes nothing, and one that is linked twice counts once.
    if (!skill || !tokens || found.has(key) || seen.has(id)) continue;
    seen.add(id);
    found.set(key, { id, name: skill.name, tokens, usage: skill.usage, agent });
  }

  const costs = [...found.values()].sort(
    (a, b) => b.tokens - a.tokens || a.name.localeCompare(b.name),
  );
  const average = sum(costs.map(({ tokens }) => tokens)) / costs.length;
  return costs.map(({ agent, ...cost }) => ({
    ...cost,
    isCostly: used.has(agent) && !cost.usage && cost.tokens >= average,
  }));
}
