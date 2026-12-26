import type { Repository } from '@harnessia/core';
import { formatDay } from './formatDay';

export function RepositoryFacts({ repository }: { repository: Repository }) {
  const { path, url, state } = repository;

  return (
    <dl className="facts">
      {state && (
        <>
          <dt>Branch</dt>
          <dd>{state.branch ?? 'No branch (detached)'}</dd>
          <dt>Last commit</dt>
          <dd>
            {state.commit
              ? `${state.commit.id.slice(0, 7)} · ${formatDay(state.commit.date)} · ${state.commit.subject}`
              : 'No commits yet'}
          </dd>
          {/* The reasons to need attention already list them. */}
          {!state.changes && (
            <>
              <dt>Changes</dt>
              <dd>
                {state.modified === undefined
                  ? 'Could not be checked'
                  : 'No uncommitted changes'}
              </dd>
            </>
          )}
        </>
      )}
      <dt>Path</dt>
      <dd>{path}</dd>
      {state && (
        <>
          <dt>Remote</dt>
          <dd>{url ?? 'No remote'}</dd>
        </>
      )}
    </dl>
  );
}
