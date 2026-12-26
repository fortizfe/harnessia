import type { PluginCopy, Skill, Warning } from './model';

/**
 * Different skills that share a name: one warning for each plugin that is in several
 * versions, and one for each other name.
 */
export function findRepeated(skills: Skill[]): Warning[] {
  const names: Warning[] = [];
  /** Skills of each plugin that are in more than one version. */
  const plugins = new Map<string, Skill[]>();
  for (const [name, same] of Map.groupBy(skills, (skill) => skill.name)) {
    if (same.length < 2) continue;
    let isExplained = false;
    for (const [plugin, its] of Map.groupBy(same, pluginOf)) {
      if (!plugin || countVersions(copiesOf(plugin, its)) < 2) continue;
      plugins.set(plugin, [...(plugins.get(plugin) ?? []), ...its]);
      // One version for all of them would leave a single skill with this name.
      isExplained = same.every(({ installations }) =>
        installations.every(
          (one) => one.scope === 'plugin' && one.plugin?.name === plugin,
        ),
      );
    }
    // Copies for several agents are not a problem, nor those that say the same.
    const byAgent = Map.groupBy(
      same.flatMap((skill) =>
        [...new Set(skill.installations.map(({ agent }) => agent))].map((agent) => ({
          agent,
          content: skill.content ?? skill.realPath,
        })),
      ),
      ({ agent }) => agent,
    );
    const isClash = [...byAgent.values()].some(
      (its) => new Set(its.map(({ content }) => content)).size > 1,
    );
    if (isExplained || !isClash) continue;
    const paths = same.map((skill) => skill.realPath);
    names.push({
      kind: 'duplicate-name',
      paths,
      message: `Different skills are named "${name}"`,
    });
  }

  const versions = [...plugins].map(([name, its]): Warning => {
    const copies = copiesOf(name, skills);
    return {
      kind: 'plugin-versions',
      paths: its.map((skill) => skill.realPath),
      message: `The plugin "${name}" is installed in ${countVersions(copies)} versions`,
      plugin: { name, copies, skills: [...new Set(its.map((skill) => skill.name))] },
    };
  });
  return [...versions, ...names];
}

/** Synced plugins are left out: nobody but claude.ai chooses their version. */
const pluginOf = ({ installations }: Skill) =>
  installations.find(({ scope }) => scope === 'plugin')?.plugin?.name;

const countVersions = (copies: PluginCopy[]) =>
  new Set(copies.map(({ version }) => version)).size;

/** Where a plugin is installed: first for the user and then for each project. */
function copiesOf(plugin: string, skills: Skill[]): PluginCopy[] {
  const copies = new Map<string, PluginCopy>();
  for (const { scope, plugin: from, project } of skills.flatMap((s) => s.installations)) {
    if (scope !== 'plugin' || from?.name !== plugin) continue;
    const { version, scope: installed } = from;
    copies.set(JSON.stringify([project, version, installed]), {
      ...(version && { version }),
      ...(project && { project }),
      ...(installed && { scope: installed }),
    });
  }
  return [...copies.values()].sort((a, b) =>
    (a.project ?? '') < (b.project ?? '') ? -1 : 1,
  );
}
