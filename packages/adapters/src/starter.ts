import { join } from 'node:path';
import {
  findPublished,
  findUncommitted,
  lastCommit,
  type Repository,
  type Skill,
  type StartPart,
  type StartPlan,
  type StepResult,
} from '@harnessia/core';
import { createComparison } from './createComparison';
import { exists } from './exists';
import { hashFile } from './hashFile';
import { hashFiles } from './hashFiles';
import { inBatches } from './inBatches';
import { listBaseParts } from './listBaseParts';
import { listParts } from './listParts';
import { toStartPart } from './Part';
import { planInstall } from './planInstall';
import { planStart } from './planStart';
import { readLock } from './readLock';
import { rehearse } from './rehearse';
import { runApm } from './runApm';
import { wholePart } from './wholePart';

const GONE = 'What you chose is no longer there. Choose again.';
const MANIFESTS = ['apm.yml', 'apm.lock.yaml'];
const PLUGINS = '.agents/plugins';
/** The files that APM changes, or reads to know what it has to do. */
const SETTINGS = [
  ...MANIFESTS,
  '.gitignore',
  '.gitattributes',
  '.mcp.json',
  '.claude/settings.json',
  '.codex/config.toml',
  '.cursor/mcp.json',
  '.gemini/settings.json',
  '.vscode/mcp.json',
];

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
    if (!steps?.length) return { problem: GONE };
    return rehearse(steps, target.path);
  },

  /** The same, to bring a project closer to its base. */
  async rehearseUpdate(
    base: Repository,
    project: Repository,
    chosen: unknown,
  ): Promise<StartPlan | { problem: string; output?: string }> {
    const ids = new Set(Array.isArray(chosen) ? chosen : []);
    const whole = wholePart(base, await findPublished(base.path, base.path));
    const compare = createComparison(base, await listBaseParts(base), whole);
    const { updates } = await compare(project);
    const parts = updates.filter(({ id, reason }) => ids.has(id) && !reason);
    const steps = planInstall(parts, project.path);
    if (parts.length !== ids.size || steps.length === 0) return { problem: GONE };

    const lock = await readLock(project.path);
    const packages = 'packages' in lock ? lock.packages : [];
    const installed = packages.flatMap(({ files }) => files.map(([path]) => path));
    const plugins = await hashFiles(join(project.path, PLUGINS)).catch(() => new Map());
    const plan = await rehearse(steps, project.path, [
      ...SETTINGS,
      ...installed,
      ...[...plugins.keys()].map((path) => `${PLUGINS}/${path}`),
    ]);
    if ('problem' in plan) return plan;

    // Git could not give them back.
    const old = plan.files.filter(({ state }) => state !== 'new').map(({ path }) => path);
    const uncommitted = await findUncommitted(project.path, old);
    if (uncommitted.length === 0) return plan;
    return {
      problem: `It would change files with changes that are not committed: ${uncommitted.join(', ')}. Commit them or discard them first.`,
    };
  },

  /** How everything that a plan depends on is now, to know if it changes. */
  async stamp(source: Repository, target: Repository, { files }: StartPlan) {
    const hash = async (root: string, paths: string[]) =>
      Object.fromEntries(
        await inBatches(paths, async (path) => [path, await hashFile(join(root, path))]),
      ) as Record<string, string>;
    const paths = files.map(({ path }) => path);
    return {
      source: {
        ...(await hash(source.path, MANIFESTS)),
        commit: await lastCommit(source.path, source.path),
      },
      files: await hash(target.path, [...new Set([...MANIFESTS, ...paths])]),
    };
  },

  /** Then nothing may start it again: APM would replace its `apm.yml`. */
  isStarted: (repository: string) => exists(join(repository, 'apm.yml')),

  async run(command: string[], folder: string): Promise<StepResult> {
    const { ok, message } = await runApm(command.slice(1), folder);
    return { ok, message };
  },
};
