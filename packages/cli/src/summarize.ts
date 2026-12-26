import type { ScanResult } from '@harnessia/core';
import { measureCosts } from '@harnessia/core/measureCosts';
import { shareableName } from '@harnessia/core/shareableName';
import { sum } from '@harnessia/core/sum';

/** What a harness costs, for others to read. */
export interface HarnessReport {
  scannedAt: string;
  /** How many were found. */
  skills: number;
  /** How many were searched. */
  folders: number;
  /** Whether the uses of skills are known. */
  hasUsage: boolean;
  /** Skills without recorded uses, the heaviest first. */
  unused: { name: string; tokens: number; repositories: number }[];
  /** Tokens in every session, the heaviest first. */
  repositories: { name: string; tokens: number; unused?: number }[];
  /** What is there more than once, in words. */
  repeated: string[];
  /** Agents that are set up and do not record uses. */
  unmeasured: string[];
  /** How many warnings there are of things that could not be read. */
  unread: number;
}

const REPEATED = ['duplicate-name', 'plugin-versions'];

/** Copies one by one the fields that can leave this computer: no paths nor addresses. */
export function summarize(scan: ScanResult, scannedAt: string): HarnessReport {
  const { agents, warnings } = scan;
  const skills = new Map(scan.skills.map((skill) => [skill.id, skill]));
  const hasUsage = agents.some((agent) => agent.hasUsage);
  const unused = new Map<string, HarnessReport['unused'][number]>();

  const repositories = scan.repositories.map((repository) => {
    const costs = measureCosts(agents, repository.loaded, skills);
    const idle = hasUsage ? costs.filter(({ usage }) => !usage) : [];
    for (const { id, name, tokens } of idle) {
      const known = unused.get(id);
      unused.set(id, {
        name,
        tokens: Math.max(tokens, known?.tokens ?? 0),
        repositories: (known?.repositories ?? 0) + 1,
      });
    }
    return {
      name: shareableName(repository),
      tokens: sum(costs.map(({ tokens }) => tokens)),
      ...(hasUsage && { unused: sum(idle.map(({ tokens }) => tokens)) }),
    };
  });

  const isRepeated = ({ kind }: { kind: string }) => REPEATED.includes(kind);
  return {
    scannedAt,
    skills: skills.size,
    folders: scan.folders.filter(({ problem }) => !problem).length,
    hasUsage,
    unused: [...unused.values()].sort((a, b) => b.tokens - a.tokens),
    repositories: repositories.sort((a, b) => b.tokens - a.tokens),
    repeated: warnings.filter(isRepeated).map(({ message }) => message),
    unmeasured: agents.flatMap((agent) =>
      agent.isConfigured && !agent.hasUsage ? agent.name : [],
    ),
    unread: warnings.filter((warning) => !isRepeated(warning)).length,
  };
}
