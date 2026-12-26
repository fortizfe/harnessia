import type { Base, BaseProject, Repository } from '@harnessia/core';
import { useState } from 'react';
import { sessionKey } from './api';
import { describePart } from './describePart';
import { followsBase, isUpToDate } from './followsBase';
import { RenewDialog } from './RenewDialog';
import { request } from './request';

interface Props {
  base: Base;
  repositories: Repository[];
  onRescan: () => Promise<void>;
}

/** Each repository against each part of the base. */
export function TeamMap({ base, repositories, onRescan }: Props) {
  const [onlyDifferent, setOnlyDifferent] = useState(false);
  const [status, setStatus] = useState('');
  /** Id of the repository to bring up to date. */
  const [updating, setUpdating] = useState<string>();
  const { projects, parts } = base;
  const byId = new Map(repositories.map((one) => [one.id, one]));
  const compared = new Set(projects.flatMap((one) => one.parts.map(({ part }) => part)));
  const columns = parts.filter(({ id }) => compared.has(id));
  const different = projects.filter((one) => !followsBase(one));
  const shown = onlyDifferent ? different : projects;
  const following = projects.length - different.length;

  const project = projects.find((one) => one.repository === updating);

  function close() {
    setUpdating(undefined);
    // The browser gives the focus back to the button, unless it is gone.
    if (!project || !canUpdate(project)) document.getElementById('map')?.focus();
  }

  async function exclude(id: string, isExcluded: boolean) {
    setStatus('');
    const answer = await request<object>('PUT', `/api/base/projects/${id}`, {
      isExcluded,
    });
    if ('error' in answer) return setStatus(String(answer.error));
    await onRescan();
    const name = byId.get(id)?.name;
    setStatus(isExcluded ? `${name} is left out` : `${name} is in the map again`);
    // The button is gone, and the focus with it.
    document.getElementById('map')?.focus();
  }

  return (
    <section aria-labelledby="map">
      <h3 id="map" tabIndex={-1}>
        {following} of {projects.length}{' '}
        {projects.length === 1 ? 'repository follows' : 'repositories follow'} the base
      </h3>
      <p className="count">
        Compared with the commit of the base that you have, without using the network.
      </p>
      {different.length > 0 && following > 0 && (
        <button
          type="button"
          className="toggle"
          aria-pressed={onlyDifferent}
          onClick={() => setOnlyDifferent(!onlyDifferent)}
        >
          Only what differs ({different.length})
        </button>
      )}
      {shown.length > 0 && (
        <div className="panel map">
          <table className="team-map" aria-labelledby="map">
            <thead>
              <tr>
                <th scope="col">Repository</th>
                {columns.map(({ id, name }) => (
                  <th key={id} scope="col">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((one) => {
                const { repository: id, problem, parts: states, extras } = one;
                return (
                  <tr key={id}>
                    <th scope="row">
                      <a href={`#${sessionKey()}/repo/${id}`}>{byId.get(id)?.name}</a>
                      {extras > 0 && (
                        <span className="note">{extras} more, not of the base</span>
                      )}
                      {canUpdate(one) && (
                        <button
                          type="button"
                          className="toggle"
                          onClick={() => setUpdating(id)}
                        >
                          Bring up to date{' '}
                          <span className="visually-hidden">{byId.get(id)?.name}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="toggle"
                        onClick={() => exclude(id, true)}
                      >
                        Leave out{' '}
                        <span className="visually-hidden">{byId.get(id)?.name}</span>
                      </button>
                    </th>
                    {problem && (
                      <td colSpan={Math.max(columns.length, 1)}>
                        Not comparable
                        <span className="note">{problem}</span>
                      </td>
                    )}
                    {states.map((state) => (
                      <td
                        key={state.part}
                        className={isUpToDate(state) ? 'same' : 'differs'}
                      >
                        {/* On a narrow screen there are no columns. */}
                        <span className="column" aria-hidden="true">
                          {columns.find((one) => one.id === state.part)?.name}
                        </span>
                        {describePart(state).map(({ label, detail }) => (
                          <span key={label} className="state">
                            {label}
                            {detail && <span className="note">{detail}</span>}
                          </span>
                        ))}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {base.excluded.length > 0 && (
        <details>
          <summary>Left out ({base.excluded.length})</summary>
          <ul className="skills" aria-label="Left out">
            {base.excluded.map((id) => (
              <li key={id} className="switch">
                <span>{byId.get(id)?.name}</span>
                <button
                  type="button"
                  className="toggle"
                  onClick={() => exclude(id, false)}
                >
                  Include <span className="visually-hidden">{byId.get(id)?.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {project && (
        <RenewDialog
          key={project.repository}
          project={project}
          name={byId.get(project.repository)?.name ?? ''}
          onRescan={onRescan}
          onClose={close}
        />
      )}
      <p className="count" role="status" aria-label="Map">
        {status}
      </p>
    </section>
  );
}

/** Also when there is only something to explain. */
const canUpdate = ({ updates, parts }: BaseProject) =>
  updates.length > 0 || parts.some(({ modified }) => modified);
