import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import type { AgentAdapter, Usage } from '@harnessia/core';
import { readConfig } from './readConfig';
import { asFields } from './readJson';

/**
 * How much each skill has been used, in all the projects. The file has the account and
 * the history of the user: `skillUsage` is the only key that leaves this function, and
 * only for the skills that are asked for.
 */
export async function readUsage(): ReturnType<NonNullable<AgentAdapter['readUsage']>> {
  const file = join(process.env.CLAUDE_CONFIG_DIR || homedir(), '.claude.json');
  const { skillUsage } = (await readConfig(file)).fields;
  if (typeof skillUsage !== 'object' || !skillUsage || Array.isArray(skillUsage)) return;
  const usages = asFields(skillUsage);

  return (name, { path, scope, plugin }) => {
    const owner =
      plugin?.name.split('@')[0] ?? (scope === 'synced' && 'anthropic-skills');
    // It is called by its name or by that of its folder.
    for (const called of [name, basename(path)]) {
      for (const key of owner ? [`${owner}:${called}`, called] : [called]) {
        // The short name of one in a plugin may be that of another skill.
        if (plugin && key === called) continue;
        const usage = Object.hasOwn(usages, key) && asUsage(usages[key]);
        if (usage) return usage;
      }
    }
  };
}

function asUsage(value: unknown): Usage | undefined {
  const { usageCount: count, lastUsedAt } = asFields(value);
  const date = new Date(typeof lastUsedAt === 'number' ? lastUsedAt : Number.NaN);
  if (!Number.isInteger(count) || Number(count) < 1 || Number.isNaN(date.getTime()))
    return undefined;
  return { count: Number(count), lastUsed: date.toISOString() };
}
