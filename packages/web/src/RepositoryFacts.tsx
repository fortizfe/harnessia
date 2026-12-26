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
          <dt>Changes</dt>
          <dd>{describeChanges(state.modified)}</dd>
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

function describeChanges(modified?: boolean): string {
  if (modified === undefined) return 'Could not be checked';
  return modified ? 'Uncommitted changes' : 'No uncommitted changes';
}
