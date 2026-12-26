import { realpath } from 'node:fs/promises';
import { relative, sep } from 'node:path';
import { isInside } from './isInside';
import type { AgentAdapter, Repository, Skill, Warning } from './model';

/** Fills in the skills that each agent loads when it works in each repository. */
export async function addLoaded(
  repositories: Repository[],
  skills: Skill[],
  adapters: AgentAdapter[],
): Promise<Warning[]> {
  const homes = await findHomes(repositories, skills);
  /** A file of the user is read for every repository: one warning is enough. */
  const warnings = new Map<string, Warning>();

  for (const repository of repositories) {
    for (const adapter of adapters) {
      const states = await adapter.readStates?.(repository.path);
      for (const warning of states?.warnings ?? [])
        warnings.set(warning.paths.join('\n'), warning);

      for (const skill of skills) {
        for (const installation of skill.installations) {
          const { agent, scope, plugin, project } = installation;
          if (agent !== adapter.id) continue;
          const home = project === undefined ? undefined : homes.get(project);
          if (project !== undefined && home?.repository !== repository) continue;
          repository.loaded.push({
            skill: skill.id,
            agent,
            scope,
            ...(plugin && { plugin: plugin.name }),
            ...(home?.folder && { folder: home.folder }),
            ...states?.stateOf(skill.name, installation),
          });
        }
      }
    }
  }
  return [...warnings.values()];
}

/** The innermost repository of each project, and the folder of the project inside it. */
async function findHomes(repositories: Repository[], skills: Skill[]) {
  const homes = new Map<string, { repository: Repository; folder: string }>();
  const projects = new Set(
    skills.flatMap(({ installations }) => installations.flatMap((i) => i.project ?? [])),
  );
  for (const project of projects) {
    // The agent may have written it through a link.
    const path = await realpath(project).catch(() => project);
    const [repository] = repositories
      .filter((candidate) => isInside(path, candidate.path))
      .sort((a, b) => b.path.length - a.path.length);
    if (!repository) continue;
    const folder = relative(repository.path, path).replaceAll(sep, '/');
    homes.set(project, { repository, folder });
  }
  return homes;
}
