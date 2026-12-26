import type { Agent, LoadedSkill, Scope, Skill } from '@harnessia/core';
import { describeSkills } from './describeSkills';
import { LoadedTable } from './LoadedTable';

const GROUPS: [Scope, string][] = [
  ['project', 'This project'],
  ['personal', 'Personal'],
  ['plugin', 'Plugins'],
  ['synced', 'Synced'],
];

interface Props {
  agents: Agent[];
  loaded: LoadedSkill[];
  /** By id. */
  skills: Map<string, Skill>;
}

/** What each agent has at hand in a repository, wherever it is installed. */
export function LoadedSkills({ agents, loaded, skills }: Props) {
  /** Copies with the same content are the same skill for whoever uses them. */
  const copyOf = ({ skill: id }: LoadedSkill) => {
    const skill = skills.get(id);
    return `${skill?.name}\n${skill?.content ?? id}`;
  };
  const count = (some: LoadedSkill[]) => new Set(some.map(copyOf)).size;
  const off = count(loaded.filter(({ state }) => state === 'off'));
  const columns = agents.filter(
    ({ id, isConfigured }) => isConfigured || loaded.some(({ agent }) => agent === id),
  );
  const copies = Map.groupBy(new Set(loaded.map(copyOf)), (copy) => copy.split('\n')[0]);

  return (
    <section aria-labelledby="loaded">
      <h4 id="loaded">What each agent loads here</h4>
      <p className="count">
        {loaded.length === 0
          ? 'No skills.'
          : `${describeSkills(count(loaded))}${off > 0 ? `, ${off} off` : ''}. `}
        Settings managed by an organization are not taken into account.
      </p>
      {GROUPS.map(([scope, label]) => {
        const group = loaded.filter((one) => one.scope === scope);
        if (group.length === 0) return null;
        const rows = Map.groupBy(group, (one) =>
          [copyOf(one), one.plugin, one.folder].join('\n'),
        );
        return (
          <details key={scope}>
            <summary>
              {label} ({count(group)})
            </summary>
            <LoadedTable
              label={label}
              agents={columns}
              rows={[...rows].map(([key, its]) => {
                const name = its[0] && skills.get(its[0].skill)?.name;
                return {
                  key,
                  name,
                  loaded: its,
                  differs: (copies.get(name)?.length ?? 0) > 1,
                };
              })}
            />
          </details>
        );
      })}
    </section>
  );
}
