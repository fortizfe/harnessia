import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import type { AgentAdapter, SkillRoot } from '@harnessia/core';
import { findProjects } from './findProjects';
import { listFolders } from './listFolders';
import { readInstalledPlugins } from './readInstalledPlugins';
import { readStates } from './readStates';
import { readSyncedPlugins } from './readSyncedPlugins';

const configFolder = () =>
  resolve(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'));

export const claudeCode: AgentAdapter = {
  id: 'claude-code',
  async locate(folders) {
    const config = configFolder();
    const synced = join(config, 'skills', 'synced');
    const [projects, installed, syncedPlugins, accounts] = await Promise.all([
      findProjects(folders, config),
      readInstalledPlugins(config),
      readSyncedPlugins(config),
      listFolders(synced),
    ]);

    const roots: SkillRoot[] = [
      { path: join(config, 'skills'), scope: 'personal', skip: ['synced'] },
      ...projects.found.map((project) => ({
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
      warnings: [...projects.warnings, ...installed.warnings],
    };
  },
  readStates: (repository) => readStates(configFolder(), repository),
};
