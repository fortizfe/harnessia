import { join } from 'node:path';
import type { AgentAdapter, HookSet, LoadedState, SkillState } from '@harnessia/core';
import { readSettings, type Settings } from './readSettings';

const STATES = new Set<unknown>(['on', 'name-only', 'user-invocable-only', 'off']);
const isState = (value: unknown): value is SkillState => STATES.has(value);

/**
 * What the settings of Claude Code say about the skills in a repository. The settings
 * that an organization manages are not read.
 */
export async function readStates(
  config: string,
  repository: string,
): Promise<
  Awaited<ReturnType<NonNullable<AgentAdapter['readStates']>>> & { hooks: HookSet[] }
> {
  const own = join(repository, '.claude');
  // The first one that names a skill or plugin decides.
  const files = await Promise.all(
    [
      // Two of them are the same when the repository is the home folder.
      ...new Set([
        join(own, 'settings.local.json'),
        join(own, 'settings.json'),
        join(config, 'settings.json'),
      ]),
    ].map(readSettings),
  );

  return {
    hooks: files.toReversed().flatMap(({ hooks }) => hooks),
    stateOf(name, { scope, plugin }) {
      if (!plugin)
        return decide(files, 'on', ({ skillOverrides }) => {
          const value = Object.hasOwn(skillOverrides, name) && skillOverrides[name];
          return isState(value) ? value : undefined;
        });
      const isSynced = scope === 'synced';
      const id = isSynced ? `${plugin.name.split('@')[0]}@synced` : plugin.name;
      // shortcut: a synced plugin that is off by default is shown as on; read its
      // `defaultEnabled` if one appears.
      return decide(files, isSynced ? 'on' : 'off', ({ enabledPlugins }) => {
        const value = Object.hasOwn(enabledPlugins, id) ? enabledPlugins[id] : undefined;
        if (value === true) return 'on';
        return value === false ? 'off' : undefined;
      });
    },
    warnings: files
      .filter(({ isDamaged }) => isDamaged)
      .map(({ file }) => ({
        kind: 'unreadable',
        paths: [file],
        message: 'These settings of Claude Code are not valid',
      })),
  };
}

function decide(
  files: Settings[],
  otherwise: SkillState,
  read: (settings: Settings) => SkillState | undefined,
): LoadedState {
  for (const settings of files) {
    // It could say anything.
    if (settings.isDamaged) return { decidedBy: settings.file };
    const state = read(settings);
    if (state) return { state, decidedBy: settings.file };
  }
  return { state: otherwise };
}
