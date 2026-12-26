import type { UpdateStep } from '@harnessia/core';
import type { Part } from './Part';
import { planInstall } from './planInstall';

/** How APM calls the agents of Harnessia. */
const TARGETS: Record<string, string> = {
  'claude-code': 'claude',
  codex: 'codex',
  copilot: 'copilot',
  gemini: 'gemini',
  cursor: 'cursor',
};

/** The commands that start a repository with some parts, for some agents. */
export function planStart(
  parts: Part[],
  agents: string[],
  folder: string,
): UpdateStep[] | undefined {
  const targets = agents.flatMap((agent) =>
    Object.hasOwn(TARGETS, agent) ? [TARGETS[agent]] : [],
  );
  if (targets.length === 0) return undefined;
  const target = ['--target', targets.join(',')];
  const steps = planInstall(parts, folder, target);
  // A server needs the `apm.yml` that the packages create.
  return parts.some(({ reference }) => reference) || steps.length === 0
    ? steps
    : [{ command: ['apm', 'init', '--yes', ...target], folder }, ...steps];
}
