import { homedir } from 'node:os';
import { join } from 'node:path';
import type { AgentAdapter, SkillRoot } from '@harnessia/core';
import { exists } from './exists';
import { findInstructions, type InstructionPlace } from './findInstructions';
import { findProjects } from './findProjects';

/** An agent that reads its skills from fixed folders, such as `.agents/skills`. */
export function fileAgent(agent: {
  id: string;
  name: string;
  /** Its own folder, which is there when it is set up. */
  home: () => string;
  /** Folders whose `skills` are of the user. */
  personal: () => string[];
  project: string[];
  instructions: (repository: string) => InstructionPlace[];
}): AgentAdapter {
  return {
    id: agent.id,
    name: agent.name,
    readHarness: async (repository) => ({
      instructions: await findInstructions(agent.instructions(repository)),
    }),
    async locate(folders) {
      const [{ found }, isConfigured] = await Promise.all([
        findProjects(folders),
        exists(agent.home()),
      ]);
      const personal = isConfigured ? agent.personal() : [];
      const roots: SkillRoot[] = [
        ...personal.map((folder) => ({
          path: join(folder, 'skills'),
          scope: 'personal' as const,
          // In the folder of Claude Code, it holds skills but is not one.
          skip: ['synced'],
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
