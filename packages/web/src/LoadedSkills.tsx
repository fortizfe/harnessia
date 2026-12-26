import type { Agent, LoadedSkill, Scope, Skill } from '@harnessia/core';
import { useState } from 'react';
import { describeSkills } from './describeSkills';
import { LoadedTable } from './LoadedTable';
import { ToggleDialog } from './ToggleDialog';

const GROUPS: [Scope, string][] = [
  ['project', 'This project'],
  ['personal', 'Personal'],
  ['plugin', 'Plugins'],
  ['synced', 'Synced'],
];

interface Props {
  /** Id of the repository. */
  repository: string;
  agents: Agent[];
  loaded: LoadedSkill[];
  /** By id. */
  skills: Map<string, Skill>;
  onRescan: () => Promise<void>;
}

/** What each agent has at hand in a repository, wherever it is installed. */
export function LoadedSkills(props: Props) {
  const { repository, agents, loaded, skills, onRescan } = props;
  const [chosen, setChosen] = useState<LoadedSkill>();
  const toggled = chosen && skills.get(chosen.skill);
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
            {scope === 'plugin' && (
              <p className="count">
                The skills of a plugin cannot be turned off one by one, only the whole
                plugin, in “Plugins”.
              </p>
            )}
            {scope === 'synced' && (
              <p className="count">They are turned on and off in claude.ai.</p>
            )}
            <LoadedTable
              onToggle={setChosen}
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
      {chosen && toggled && (
        <ToggleDialog
          repository={repository}
          skill={toggled}
          turnOn={chosen.state === 'off'}
          affected={loaded.filter(
            ({ agent, skill, plugin }) =>
              agent === chosen.agent &&
              !plugin &&
              skills.get(skill)?.name === toggled.name,
          )}
          onRescan={onRescan}
          onClose={() => setChosen(undefined)}
        />
      )}
    </section>
  );
}
