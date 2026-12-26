import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type {
  Repository,
  Skill,
  StartPart,
  StartPlan,
  StepResult,
} from '@harnessia/core';

export interface Starter {
  findProblem: () => Promise<string | undefined>;
  list: (
    source: Repository,
    target: Repository,
    skills: Skill[],
    isBase: boolean,
  ) => Promise<StartPart[]>;
  rehearse: (
    source: Repository,
    target: Repository,
    skills: Skill[],
    isBase: boolean,
    chosen: { parts: unknown; agents: unknown },
  ) => Promise<StartPlan | { problem: string; output?: string }>;
  rehearseUpdate: (
    base: Repository,
    project: Repository,
    chosen: unknown,
  ) => Promise<StartPlan | { problem: string; output?: string }>;
  isStarted: (repository: string) => Promise<boolean>;
  /** How everything that a plan depends on is now, and each of its files. */
  stamp: (source: Repository, target: Repository, plan: StartPlan) => Promise<Stamp>;
  run: (command: string[], folder: string) => Promise<StepResult>;
}

interface Stamp {
  source: unknown;
  files: Record<string, string>;
}

const NOT_RUN: StepResult = { ok: false, message: 'Not run: the one before failed.' };

/** Keeps the last plan that the user has seen: the browser only sends its id. */
export function createStarts(starter: Starter) {
  let last:
    | {
        id: string;
        folder: string;
        plan: StartPlan;
        done: number;
        isTried: boolean;
        /** As it was in the review, and after the last try. */
        first: Stamp;
        now: Stamp;
        stamp: () => Promise<Stamp>;
      }
    | undefined;

  return {
    async prepare(
      source: Repository,
      target: Repository,
      plan: Awaited<ReturnType<Starter['rehearse']>>,
    ) {
      if ('problem' in plan) return plan;
      const stamp = () => starter.stamp(source, target, plan);
      const first = await stamp();
      const id = randomUUID();
      const folder = target.path;
      last = { id, folder, plan, done: 0, isTried: false, first, now: first, stamp };
      return { id, ...plan };
    },

    /** Why a plan cannot be run, if that is the case. */
    async findProblem(id: string): Promise<string | undefined> {
      if (last?.id !== id) return 'There is a newer review. Review it again.';
      if (last.plan.files.some(({ state }) => state === 'taken'))
        return 'Some of its files are already there.';
      if (!isDeepStrictEqual(await last.stamp(), last.now))
        return 'Something has changed since you reviewed it. Review it again.';
      return undefined;
    },

    /** The result of each command. After a failure, it goes on from the one that failed. */
    async *run(): AsyncGenerator<StepResult> {
      if (!last) return;
      const current = last;
      const { plan, folder, isTried, first } = current;
      current.isTried = true;
      let failed = false;
      for (const [i, step] of plan.steps.entries()) {
        let result: StepResult = failed ? NOT_RUN : { ok: true, message: 'Done' };
        if (!failed && i >= current.done) {
          // Another `init` would replace the file of the first one.
          const isMade = isTried && step.command[1] === 'init';
          if (!isMade || !(await starter.isStarted(folder)))
            result = await starter.run(step.command, folder);
          if (result.ok) current.done = i + 1;
          else failed = true;
        }
        if (i < plan.steps.length - 1) {
          yield result;
          continue;
        }
        current.now = await current.stamp();
        const { files } = current.now;
        const written = plan.files.filter(
          ({ path }) => files[path] !== first.files[path],
        );
        yield { ...result, files: written.map(({ path }) => path) };
      }
    },
  };
}
