import { hashFolder } from './hashFolder';
import type { Skill, Warning } from './model';
import { findRepositoryRoot, readRepository } from './readRepository';
import { readSkillLock } from './readSkillLock';
import { findGitProblem } from './runGit';

/** Fills in where each skill comes from and its version. Returns what could not be read. */
export async function addSources(skills: Skill[]): Promise<Warning[]> {
  const repositories = new Map<string, Skill[]>();
  for (const skill of skills) {
    const root = await findRepositoryRoot(skill.realPath);
    if (root) repositories.set(root, [...(repositories.get(root) ?? []), skill]);
  }

  const warnings = await addRepositories(repositories);

  for (const skill of skills) {
    if (skill.origin.kind === 'unknown') {
      skill.origin = (await readSkillLock(skill.realPath)) ?? skill.origin;
    }
    skill.version ??= await hashFolder(skill.realPath).then(
      (value) => ({ value, source: 'hash' as const }),
      () => undefined,
    );
  }
  return warnings;
}

async function addRepositories(repositories: Map<string, Skill[]>): Promise<Warning[]> {
  if (repositories.size === 0) return [];
  const roots = [...repositories.keys()].sort();
  const problem = await findGitProblem();
  if (problem) {
    const message = `${problem} The origin of skills in repositories is not shown.`;
    return [{ kind: 'git-missing', paths: roots, message }];
  }

  const failed = await Promise.all(
    roots.map(async (root) => {
      const skills = repositories.get(root) ?? [];
      try {
        const folders = skills.map((skill) => skill.realPath);
        const repository = await readRepository(root, folders);
        for (const skill of skills) {
          if (!repository.tracked.has(skill.realPath)) continue;
          skill.origin = repository.origin;
          skill.version ??= repository.versions.get(skill.realPath);
        }
        return repository.failed;
      } catch {
        return true;
      }
    }),
  );
  return roots
    .filter((_, i) => failed[i])
    .map((root) => ({
      kind: 'git-failed',
      paths: [root],
      message: 'Git could not read this repository. Some versions come from the content.',
    }));
}
