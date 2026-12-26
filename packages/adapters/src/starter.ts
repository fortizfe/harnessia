import { join } from 'node:path';
import type {
  Repository,
  Skill,
  StartPart,
  StartPlan,
  StepResult,
} from '@harnessia/core';
import { exists } from './exists';
import { listParts } from './listParts';
import { toStartPart } from './Part';
import { planStart } from './planStart';
import { rehearse } from './rehearse';
import { runApm } from './runApm';

/** Starts the harness of a repository with parts of another, with APM. */
export const starter = {
  /** Why APM cannot be used on this machine, if that is the case. */
  async findProblem(): Promise<string | undefined> {
    const { ok, output } = await runApm(['--version'], process.cwd(), {
      timeout: 20_000,
    });
    if (!ok && !output) return 'APM is not installed, or it does not work.';
    const major = /(\d+)\.\d+/.exec(output)?.[1];
    return ok && Number(major) >= 1 ? undefined : 'This needs APM 1.0 or later.';
  },

  async list(
    source: Repository,
    target: Repository,
    skills: Skill[],
    isBase: boolean,
  ): Promise<StartPart[]> {
    const parts = await listParts(source, target, skills, isBase);
    return parts.map(toStartPart);
  },

  /** Uses the network, and writes nothing in the repository. */
  async rehearse(
    source: Repository,
    target: Repository,
    skills: Skill[],
    isBase: boolean,
    chosen: { parts: unknown; agents: unknown },
  ): Promise<StartPlan | { problem: string; output?: string }> {
    const ids = new Set(Array.isArray(chosen.parts) ? chosen.parts : []);
    const agents = Array.isArray(chosen.agents) ? chosen.agents.map(String) : [];
    const all = await listParts(source, target, skills, isBase);
    const parts = all.filter(({ id, reason }) => ids.has(id) && !reason);
    const steps =
      parts.length === ids.size ? planStart(parts, agents, target.path) : undefined;
    if (!steps) return { problem: 'What you chose is no longer there. Choose again.' };
    return rehearse(steps, target.path);
  },

  /** Then nothing may start it again: APM would replace its `apm.yml`. */
  isStarted: (repository: string) => exists(join(repository, 'apm.yml')),

  /** The new files of a plan that are already in the repository. */
  async findWritten({ files }: StartPlan, repository: string): Promise<string[]> {
    const written: string[] = [];
    for (const { path, state } of files)
      if (state === 'new' && (await exists(join(repository, path)))) written.push(path);
    return written;
  },

  async run(command: string[], folder: string): Promise<StepResult> {
    const { ok, message } = await runApm(command.slice(1), folder);
    return { ok, message };
  },
};
