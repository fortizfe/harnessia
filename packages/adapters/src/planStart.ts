import type { UpdateStep } from '@harnessia/core';
import type { Part } from './listParts';

/** How APM calls the agents of Harnessia. */
const TARGETS: Record<string, string> = {
  'claude-code': 'claude',
  codex: 'codex',
  copilot: 'copilot',
  gemini: 'gemini',
  cursor: 'cursor',
};

/** The commands that install some parts for some agents. Never `--force`. */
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
  const references = parts.flatMap(({ reference }) => reference ?? []);
  const servers = parts.flatMap(({ server }) => (server ? [server] : []));
  if (references.length + servers.length === 0) return undefined;

  const install = ['apm', 'install', ...target];
  return [
    // A server needs the `apm.yml` that the packages create.
    references.length > 0
      ? { command: [...install, ...references], folder }
      : { command: ['apm', 'init', '--yes', ...target], folder },
    ...servers.map((server) => ({ command: [...install, ...server], folder })),
  ];
}
