import type { UpdateStep } from '@harnessia/core';
import { PLUGIN_NAME } from './planUpdate';

/** The command that turns a plugin on or off for the user in one repository. */
export function planToggle(
  plugin: string,
  action: 'enable' | 'disable',
  repository: string,
): UpdateStep | undefined {
  if (!PLUGIN_NAME.test(plugin)) return undefined;
  const command = ['claude', 'plugin', action, plugin, '--scope', 'local', '--json'];
  return { command, folder: repository };
}
