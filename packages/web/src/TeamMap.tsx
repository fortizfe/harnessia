import type { Base, BaseProject, Repository } from '@harnessia/core';
import { useState } from 'react';
import { sessionKey } from './api';
import { describeSummary } from './describeSummary';
import { ExportDialog } from './ExportDialog';
import { MapTable } from './MapTable';
import { RenewDialog } from './RenewDialog';
import { request } from './request';
import { toReport } from './toReport';

interface Props {
  base: Base;
  repositories: Repository[];
  scannedAt: string;
  onRescan: () => Promise<void>;
}

/** Each repository against each part of the base. */
export function TeamMap({ base, repositories, scannedAt, onRescan }: Props) {
  const [onlyDifferent, setOnlyDifferent] = useState(false);
  const [status, setStatus] = useState('');
  /** Id of the repository to bring up to date. */
  const [updating, setUpdating] = useState<string>();
  const [isExporting, setIsExporting] = useState(false);
  const { projects } = base;
  const report = toReport(base, repositories, scannedAt);
  const byId = new Map(repositories.map((one) => [one.id, one]));
  const projectOf = new Map(report.repositories.map((row, i) => [row, projects[i]]));
  const different = report.repositories.filter((one) => !one.followsBase);
  const shown = onlyDifferent ? different : report.repositories;
  const { following } = report.summary;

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
        {describeSummary(report.summary)}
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
      {projects.length > 0 && (
        <button type="button" className="toggle" onClick={() => setIsExporting(true)}>
          Export
        </button>
      )}
      {shown.length > 0 && (
        <div className="panel map">
          <MapTable rows={shown}>
            {(row) => {
              const one = projectOf.get(row);
              if (!one) return row.name;
              return (
                <>
                  <a href={`#${sessionKey()}/repo/${one.repository}`}>{row.name}</a>
                  {canUpdate(one) && (
                    <button
                      type="button"
                      className="toggle"
                      onClick={() => setUpdating(one.repository)}
                    >
                      Bring up to date <span className="visually-hidden">{row.name}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="toggle"
                    onClick={() => exclude(one.repository, true)}
                  >
                    Leave out <span className="visually-hidden">{row.name}</span>
                  </button>
                </>
              );
            }}
          </MapTable>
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
      {isExporting && (
        <ExportDialog
          report={report}
          isFiltered={shown.length < projects.length}
          onClose={() => setIsExporting(false)}
        />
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
