import { realpath } from 'node:fs/promises';
import { basename } from 'node:path';
import { createSkill } from './createSkill';
import { hashFolder } from './hashFolder';
import { idOf } from './idOf';
import type { Origin, Repository, Skill, Warning } from './model';
import { findRepositoryRoot, readRepository } from './readRepository';
import { readSkillLock } from './readSkillLock';
import { findGitProblem } from './runGit';

/** Read this many repositories at a time: each one runs several git processes. */
const BATCH = 8;

/**
 * Fills in where each skill comes from and its version, and reads the repositories: those
 * in `found` and those that hold a skill.
 */
export async function addSources(
  skills: Skill[],
  found: string[] = [],
): Promise<{
  warnings: Warning[];
  repositories: Repository[];
  availableSkills: Skill[];
}> {
  const roots = new Map<string, Skill[]>(found.map((root) => [root, []]));
  for (const skill of skills) {
    const version = pluginOf(skill)?.version;
    if (version) skill.version ??= { value: version, source: 'plugin' };
    const root = await findRepositoryRoot(skill.realPath);
    if (root) roots.set(root, [...(roots.get(root) ?? []), skill]);
  }

  const result = await readRepositories(roots);

  for (const skill of [...skills, ...result.availableSkills]) {
    if (skill.origin.kind === 'unknown' && skill.installations.length > 0) {
      skill.origin =
        (await readSkillLock(skill.realPath)) ?? pluginOrigin(skill) ?? skill.origin;
    }
    skill.version ??= await hashFolder(skill.realPath).then(
      (value) => ({ value, source: 'hash' as const }),
      () => undefined,
    );
  }
  return result;
}

const pluginOf = (skill: Skill) =>
  skill.installations.find((installation) => installation.plugin)?.plugin;

function pluginOrigin(skill: Skill): Origin | undefined {
  const plugin = pluginOf(skill);
  return plugin && { kind: 'declared', name: plugin.name, file: plugin.file };
}

async function readRepositories(roots: Map<string, Skill[]>) {
  const warnings: Warning[] = [];
  const repositories: Repository[] = [];
  const availableSkills: Skill[] = [];
  const sorted = [...roots.keys()].sort();
  if (sorted.length === 0) return { warnings, repositories, availableSkills };

  const problem = await findGitProblem();
  if (problem) {
    const message = `${problem} The origin of skills in repositories is not shown.`;
    warnings.push({ kind: 'git-missing', paths: sorted, message });
  }

  const failed: string[] = [];
  async function read(root: string) {
    const installed = roots.get(root) ?? [];
    const repository: Repository = {
      id: idOf(root),
      name: basename(root),
      path: root,
      skills: installed.map((skill) => skill.id),
      loaded: [],
      harness: {
        isStarted: false,
        plugins: [],
        instructions: [],
        servers: [],
        hooks: [],
      },
    };
    repositories.push(repository);
    if (problem) return;
    try {
      const folders = installed.map((skill) => skill.realPath);
      const reading = await readRepository(root, folders);
      const { origin, state, tracked, versions } = reading;
      repository.name = origin.name;
      if (origin.url) repository.url = origin.url;
      if (state) repository.state = state;
      for (const skill of installed) {
        if (!tracked.has(skill.realPath)) continue;
        skill.origin = origin;
        skill.version ??= versions.get(skill.realPath);
      }
      // macOS and git may write the same accent in two ways.
      const known = new Set(folders.map((folder) => folder.normalize()));
      for (const folder of tracked) {
        if (known.has(folder.normalize())) continue;
        const skill = await readAvailable(folder);
        if (!skill) continue;
        skill.origin = origin;
        skill.version ??= versions.get(folder);
        availableSkills.push(skill);
        repository.skills.push(skill.id);
      }
      if (reading.failed) failed.push(root);
    } catch {
      failed.push(root);
    }
  }
  for (let i = 0; i < sorted.length; i += BATCH) {
    await Promise.all(sorted.slice(i, i + BATCH).map(read));
  }

  for (const root of failed.sort()) {
    const message =
      'Git could not read this repository. Some versions come from the content.';
    warnings.push({ kind: 'git-failed', paths: [root], message });
  }
  repositories.sort(
    (a, b) => a.name.localeCompare(b.name, 'en') || a.path.localeCompare(b.path, 'en'),
  );
  return { warnings, repositories, availableSkills };
}

/** A tracked folder that is not installed, unless it cannot be read or leads elsewhere. */
async function readAvailable(folder: string): Promise<Skill | undefined> {
  try {
    // A link in the working copy could lead anywhere.
    if ((await realpath(folder)) !== folder) return undefined;
    return (await createSkill(folder, basename(folder)))?.skill;
  } catch {
    return undefined;
  }
}
