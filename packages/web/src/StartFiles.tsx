import type { StartPlan } from '@harnessia/core';

const STATES = {
  new: 'New',
  changed: 'Changes',
  removed: 'Goes away',
  taken: 'Already there',
};

/** The files that a plan changes. */
export function StartFiles({ files }: { files: StartPlan['files'] }) {
  const isTaken = files.some(({ state }) => state === 'taken');
  return (
    <details open={files.length < 12 || isTaken}>
      <summary>
        {files.length} {files.length === 1 ? 'file' : 'files'}
      </summary>
      <ul className="files" aria-label="Files">
        {files.map(({ path, state }) => (
          <li key={path}>
            <span>{STATES[state]}</span>
            <code>{path}</code>
          </li>
        ))}
      </ul>
    </details>
  );
}
