import type { PluginCopy, UpdateStep } from '@harnessia/core';

/** They end up in a command, and in the terminal of who copies it. */
export const PLUGIN_NAME = /^(\w[\w.-]*)@(\w[\w.-]*)$/;
const SCOPES = ['user', 'project', 'local', 'managed'];

/** The commands that take every copy of a plugin to its last version, if they are known. */
export function planUpdate(
  plugin: string,
  copies: PluginCopy[],
): UpdateStep[] | undefined {
  const market = PLUGIN_NAME.exec(plugin)?.[2];
  if (!market) return undefined;
  const steps: UpdateStep[] = [
    // Without it, the last version is the one of the last refresh.
    { command: ['claude', 'plugin', 'marketplace', 'update', market, '--json'] },
  ];
  for (const { scope, project } of copies) {
    if (!scope || !SCOPES.includes(scope)) return undefined;
    steps.push({
      command: ['claude', 'plugin', 'update', plugin, '--scope', scope, '--json'],
      // From any other folder, only one of the projects would be updated.
      ...(project && { folder: project }),
    });
  }
  return steps;
}
