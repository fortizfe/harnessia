import { randomUUID } from 'node:crypto';
import type {
  Repository,
  Skill,
  StartPart,
  StartPlan,
  StepResult,
} from '@harnessia/core';

export interface Starter {
  findProblem: () => Promise<string | undefined>;
  list: (source: Repository, target: Repository, skills: Skill[]) => Promise<StartPart[]>;
  rehearse: (
    source: Repository,
    target: Repository,
    skills: Skill[],
    chosen: { parts: unknown; agents: unknown },
  ) => Promise<StartPlan | { problem: string; output?: string }>;
  isStarted: (repository: string) => Promise<boolean>;
  findWritten: (plan: StartPlan, repository: string) => Promise<string[]>;
  run: (command: string[], folder: string) => Promise<StepResult>;
}

const NOT_RUN: StepResult = { ok: false, message: 'Not run: the one before failed.' };

/** Keeps the last plan that the user has seen: the browser only sends its id. */
export function createStarts(starter: Starter) {
  let last: { id: string; folder: string; plan: StartPlan; done: number } | undefined;

  return {
    async prepare(...args: Parameters<Starter['rehearse']>) {
      const plan = await starter.rehearse(...args);
      if ('problem' in plan) return plan;
      last = { id: randomUUID(), folder: args[1].path, plan, done: 0 };
      return { id: last.id, ...plan };
    },

    /** Why a plan cannot be run, if that is the case. */
    async findProblem(id: string): Promise<string | undefined> {
      if (last?.id !== id) return 'There is a newer review. Review it again.';
      if (last.done === 0 && (await starter.isStarted(last.folder)))
        return 'This repository already has an apm.yml.';
      return undefined;
    },

    /** The result of each command. After a failure, it goes on from the one that failed. */
    async *run(): AsyncGenerator<StepResult> {
      if (!last) return;
      const { plan, folder } = last;
      let failed = false;
      for (const [i, step] of plan.steps.entries()) {
        let result: StepResult = failed ? NOT_RUN : { ok: true, message: 'Done' };
        if (!failed && i >= last.done) {
          result = await starter.run(step.command, folder);
          if (result.ok) last.done = i + 1;
          else failed = true;
        }
        const isLast = i === plan.steps.length - 1;
        yield isLast
          ? { ...result, files: await starter.findWritten(plan, folder) }
          : result;
      }
    },
  };
}
