import { access, realpath } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { readJson } from './readJson';

export interface PluginSkills {
  path: string;
  isSkill?: true;
}

/**
 * Folders where Claude Code looks for the skills of a plugin. `extra` are the ones its
 * marketplace declares, and `onlyExtra` leaves out everything else.
 */
export async function findPluginSkills(
  plugin: string,
  extra: unknown,
  onlyExtra: boolean,
): Promise<PluginSkills[]> {
  const manifest = await readJson(join(plugin, '.claude-plugin', 'plugin.json'));
  const declared = [manifest?.skills, extra].flat().filter((s) => typeof s === 'string');
  const candidates = onlyExtra ? declared : ['skills', ...declared];
  // A plugin that says nothing about its skills may be a single skill.
  if (declared.length === 0 && !(await exists(join(plugin, 'skills'))))
    candidates.push('.');

  const found = new Map<string, PluginSkills>();
  for (const candidate of candidates) {
    const path = resolve(plugin, candidate);
    if (found.has(path) || !(await isInside(path, plugin))) continue;
    if (await exists(join(path, 'SKILL.md'))) {
      if (!found.has(dirname(path))) found.set(path, { path, isSkill: true });
    } else if (path !== resolve(plugin)) found.set(path, { path });
  }
  return [...found.values()];
}

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

async function isInside(path: string, folder: string): Promise<boolean> {
  try {
    const way = relative(await realpath(folder), await realpath(path));
    return way !== '..' && !way.startsWith(`..${sep}`) && !isAbsolute(way);
  } catch {
    return false;
  }
}
