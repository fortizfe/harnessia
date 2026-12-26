import { access } from 'node:fs/promises';
import { join } from 'node:path';
import type { AgentAdapter, SkillRoot } from '@harnessia/core';
import { claudeFolder } from './claudeFolder';
import { findProjects } from './findProjects';
import { listFolders } from './listFolders';
import { readInstalledPlugins } from './readInstalledPlugins';
import { readStates } from './readStates';
import { readSyncedPlugins } from './readSyncedPlugins';

export const claudeCode: AgentAdapter = {
  id: 'claude-code',
  name: 'Claude Code',
  async locate(folders) {
    const config = claudeFolder();
    const synced = join(config, 'skills', 'synced');
    const [projects, installed, syncedPlugins, accounts, isConfigured] =
      await Promise.all([
        findProjects(folders),
        readInstalledPlugins(config),
        readSyncedPlugins(config),
        listFolders(synced),
        access(config).then(
          () => true,
          () => false,
        ),
      ]);

    const roots: SkillRoot[] = [
      { path: join(config, 'skills'), scope: 'personal', skip: ['synced'] },
      ...projects.found
        .filter(({ folder }) => folder === '.claude')
        .map(({ project }) => ({
          path: join(project, '.claude', 'skills'),
          scope: 'project' as const,
          project,
        })),
      ...installed.roots,
      ...accounts.map((name) => ({ path: join(synced, name), scope: 'synced' as const })),
      ...syncedPlugins,
    ];
    return {
      roots,
      repositories: projects.repositories,
      isConfigured,
      warnings: [...projects.warnings, ...installed.warnings],
    };
  },
  readStates: (repository) => readStates(claudeFolder(), repository),
};
