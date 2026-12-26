import type { LoadedSkill, Scope, Skill } from '@harnessia/core';
import { sessionKey } from './api';
import { describeSkills } from './describeSkills';
import { describeState } from './describeState';

const GROUPS: [Scope, string][] = [
  ['project', 'This project'],
  ['personal', 'Personal'],
  ['plugin', 'Plugins'],
  ['synced', 'Synced'],
];

interface Props {
  loaded: LoadedSkill[];
  /** By id. */
  skills: Map<string, Skill>;
}

/** What Claude Code has at hand in a repository, wherever it is installed. */
export function LoadedSkills({ loaded, skills }: Props) {
  const off = countSkills(loaded.filter(({ state }) => state === 'off'));

  return (
    <section aria-labelledby="loaded">
      <h4 id="loaded">What Claude Code loads here</h4>
      <p className="count">
        {loaded.length === 0
          ? 'No skills.'
          : `${describeSkills(countSkills(loaded))}${off > 0 ? `, ${off} off` : ''}. `}
        Settings managed by an organization are not taken into account.
      </p>
      {GROUPS.map(([scope, label]) => {
        const group = loaded.filter((one) => one.scope === scope);
        if (group.length === 0) return null;
        return (
          <details key={scope}>
            <summary>
              {label} ({countSkills(group)})
            </summary>
            <ul className="skills">
              {group.map((one) => {
                const { skill: id, plugin, folder } = one;
                const state = describeState(one);
                return (
                  <li key={`${id} ${plugin} ${folder}`}>
                    <a href={`#${sessionKey()}/${id}`}>{skills.get(id)?.name}</a>
                    {plugin && <span className="note">{plugin}</span>}
                    {folder && <span className="note">Only in {folder}</span>}
                    {state && <span className="note">{state}</span>}
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </section>
  );
}

/** The same skill may be installed twice. */
const countSkills = (loaded: LoadedSkill[]) =>
  new Set(loaded.map(({ skill }) => skill)).size;
