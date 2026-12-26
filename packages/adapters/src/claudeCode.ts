import { join } from 'node:path';
import type { AgentAdapter, SkillRoot } from '@harnessia/core';
import { claudeFolder } from './claudeFolder';
import { exists } from './exists';
import { findProjects } from './findProjects';
import { listFolders } from './listFolders';
import { readHarness } from './readHarness';
import { readInstalledPlugins } from './readInstalledPlugins';
import { readStates } from './readStates';
import { readSyncedPlugins } from './readSyncedPlugins';
import { readUsage } from './readUsage';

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
        exists(config),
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
      ...syncedPlugins.roots,
    ];
    return {
      roots,
      repositories: projects.repositories,
      isConfigured,
      warnings: [...projects.warnings, ...installed.warnings],
    };
  },
  readHarness: (repository) => readHarness(claudeFolder(), repository),
  readUsage,
  readStates: (repository) => readStates(claudeFolder(), repository),
};
