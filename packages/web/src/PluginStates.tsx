import type { LoadedSkill, PluginState, Skill } from '@harnessia/core';
import { useState } from 'react';
import { describeState } from './describeState';
import { PluginDialog } from './PluginDialog';

interface Props {
  /** Id of the repository. */
  repository: string;
  plugins: PluginState[];
  loaded: LoadedSkill[];
  /** By id. */
  skills: Map<string, Skill>;
  onRescan: () => Promise<void>;
}

/** The plugins that are installed for a repository, to turn them on or off in it. */
export function PluginStates(props: Props) {
  const { repository, plugins, loaded, skills, onRescan } = props;
  const [chosen, setChosen] = useState<PluginState>();
  if (plugins.length === 0) return null;
  const on = plugins.filter(({ state }) => state === 'on').length;

  return (
    <section aria-labelledby="plugins">
      <h4 id="plugins">Plugins</h4>
      <p className="count">
        Turning one off also turns off its skills, hooks and MCP servers.
      </p>
      <details>
        <summary>
          {plugins.length} {plugins.length === 1 ? 'plugin' : 'plugins'}, {on} on
        </summary>
        <ul className="skills" aria-labelledby="plugins">
          {plugins.map((plugin) => {
            const { name, state, decidedBy } = plugin;
            return (
              <li key={name} className="switch">
                <span>
                  {name}
                  <span className="note">
                    {describeState(plugin)}
                    {decidedBy && ` · ${decidedBy}`}
                  </span>
                </span>
                <button
                  type="button"
                  className="toggle"
                  onClick={() => setChosen(plugin)}
                >
                  Turn {state === 'off' ? 'on' : 'off'}{' '}
                  <span className="visually-hidden">{name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </details>
      {chosen && (
        <PluginDialog
          repository={repository}
          plugin={chosen}
          state={plugins.find(({ name }) => name === chosen.name)?.state}
          skills={[
            // It may be installed for the user and for the project.
            ...new Set(
              loaded.flatMap(({ plugin, skill }) =>
                plugin === chosen.name ? (skills.get(skill)?.name ?? []) : [],
              ),
            ),
          ]}
          onRescan={onRescan}
          onClose={() => setChosen(undefined)}
        />
      )}
    </section>
  );
}
