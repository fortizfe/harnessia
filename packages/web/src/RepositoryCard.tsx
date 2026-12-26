import type { Repository, Skill } from '@harnessia/core';
import { sessionKey } from './api';
import { CheckStatus } from './CheckStatus';
import { formatDay } from './formatDay';
import type { Check } from './useChecks';

interface Props {
  repository: Repository;
  /** Its skills, installed or not. */
  skills: Skill[];
  gitMissing: boolean;
  check?: Check;
  onCheck: () => void;
}

export function RepositoryCard({
  repository,
  skills,
  gitMissing,
  check,
  onCheck,
}: Props) {
  const { name, path, url, state } = repository;

  return (
    <li className="card">
      <div className="title">
        <h3>{name}</h3>
        {state && (
          <button
            type="button"
            aria-disabled={check && 'pending' in check}
            onClick={onCheck}
          >
            Check <span className="visually-hidden">{name}</span>
          </button>
        )}
      </div>
      {check && <CheckStatus check={check} />}
      {!state && !gitMissing && (
        <p className="attention">Git could not read this repository.</p>
      )}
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
      {skills.length > 0 && (
        <details>
          <summary>
            Skills ({skills.length})<span className="visually-hidden"> of {name}</span>
          </summary>
          <ul>
            {skills.map((skill) => (
              <li key={skill.id}>
                <a id={`repo-skill-${skill.id}`} href={`#${sessionKey()}/${skill.id}`}>
                  {skill.name}
                </a>
                {skill.installations.length === 0 && (
                  <span className="note">
                    not installed ·{' '}
                    {skill.realPath.slice(path.length + 1) || 'the repository itself'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function describeChanges(modified?: boolean): string {
  if (modified === undefined) return 'Could not be checked';
  return modified ? 'Uncommitted changes' : 'No uncommitted changes';
}
