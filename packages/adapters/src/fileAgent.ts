import { access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AgentAdapter, SkillRoot } from '@harnessia/core';
import { findProjects } from './findProjects';

/** An agent that reads its skills from fixed folders, such as `.agents/skills`. */
export function fileAgent(agent: {
  id: string;
  name: string;
  /** Its own folder, which is there when it is set up. */
  home: () => string;
  /** Folders with the skills of the user, besides its own if it says so. */
  personal: () => string[];
  project: string[];
}): AgentAdapter {
  return {
    id: agent.id,
    name: agent.name,
    async locate(folders) {
      const [{ found }, isConfigured] = await Promise.all([
        findProjects(folders),
        access(agent.home()).then(
          () => true,
          () => false,
        ),
      ]);
      const personal = isConfigured ? agent.personal() : [];
      const roots: SkillRoot[] = [
        ...personal.map((folder) => ({
          path: join(folder, 'skills'),
          scope: 'personal' as const,
        })),
        ...found
          // Skills for Claude Code say nothing about an agent that is not here.
          .filter(({ folder }) => isConfigured || folder !== '.claude')
          .filter(({ folder }) => agent.project.includes(folder))
          .map(({ project, folder }) => ({
            path: join(project, folder, 'skills'),
            scope: 'project' as const,
            project,
          })),
      ];
      return { roots, warnings: [], isConfigured };
    },
  };
}

export const inHome = (name: string) => join(homedir(), name);
