import type { Agent, LoadedSkill } from '@harnessia/core';
import { sessionKey } from './api';
import { describeState } from './describeState';

interface Props {
  label: string;
  agents: Agent[];
  rows: {
    key: string;
    name?: string;
    /** The same skill, once for each installation. */
    loaded: LoadedSkill[];
    /** Another skill has its name, but not its content. */
    differs: boolean;
  }[];
  onToggle: (loaded: LoadedSkill) => void;
}

/** Only the settings of some agents are known, and they do not rule plugins. */
const canToggle = ({ scope, state, decidedBy }: LoadedSkill) =>
  (scope === 'personal' || scope === 'project') && Boolean(state ?? decidedBy);

/** Which agents have each skill. */
export function LoadedTable({ label, agents, rows, onToggle }: Props) {
  return (
    <div className="loaded">
      <table aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Skill</th>
            {agents.map(({ id, name }) => (
              <th key={id} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ key, name, loaded, differs }) => {
            const [first] = loaded;
            const decided = loaded.find((one) => one.decidedBy && one.state !== 'on');
            return (
              <tr key={key}>
                <th scope="row">
                  <a href={`#${sessionKey()}/${first?.skill}`}>{name}</a>
                  {first?.plugin && <span className="note">{first.plugin}</span>}
                  {first?.folder && <span className="note">Only in {first.folder}</span>}
                  {differs && <span className="note">Another copy is different</span>}
                  {decided && (
                    <span className="note">
                      {describeState(decided)} · {decided.decidedBy}
                    </span>
                  )}
                </th>
                {agents.map(({ id }) => {
                  const one = loaded.find(({ agent }) => agent === id);
                  return (
                    <td key={id}>
                      {one ? (
                        <>
                          {describeState(one)}
                          {canToggle(one) && (
                            <button
                              type="button"
                              className="toggle"
                              onClick={() => onToggle(one)}
                            >
                              Turn {one.state === 'off' ? 'on' : 'off'}{' '}
                              <span className="visually-hidden">{name}</span>
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <span aria-hidden="true">–</span>
                          <span className="visually-hidden">Not installed</span>
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
