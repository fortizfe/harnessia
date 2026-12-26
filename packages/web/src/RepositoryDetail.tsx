import type { Repository, Skill } from '@harnessia/core';
import { type RefObject, useLayoutEffect, useRef } from 'react';
import { sessionKey } from './api';
import { CheckStatus } from './CheckStatus';
import { RepositoryFacts } from './RepositoryFacts';
import type { Check } from './useChecks';

interface Props {
  /** Missing when the last scan no longer has it. */
  repository?: Repository;
  /** Its skills, installed or not. */
  skills: Skill[];
  gitMissing: boolean;
  check?: Check;
  onCheck: (repository: Repository) => void;
  title: RefObject<HTMLHeadingElement | null>;
}

export function RepositoryDetail(props: Props) {
  const { repository, skills, gitMissing, check, onCheck, title } = props;
  const article = useRef<HTMLElement>(null);
  const id = repository?.id;

  // Another repository starts at the top.
  useLayoutEffect(() => {
    if (article.current) article.current.scrollTop = 0;
  }, [id]);

  return (
    <article ref={article} className="panel" aria-labelledby="repository-name">
      <a className="back" href={`#${sessionKey()}`}>
        <span aria-hidden="true">‹ </span>Repositories
      </a>
      <div className="title">
        <h3 id="repository-name" ref={title} tabIndex={-1}>
          {repository?.name ?? 'This repository is no longer there.'}
        </h3>
        {repository?.state && (
          <button
            type="button"
            aria-disabled={check && 'pending' in check}
            onClick={() => onCheck(repository)}
          >
            Check <span className="visually-hidden">{repository.name}</span>
          </button>
        )}
      </div>
      {repository && (
        <>
          {check && <CheckStatus check={check} />}
          {!repository.state && !gitMissing && (
            <p className="attention">Git could not read this repository.</p>
          )}
          <RepositoryFacts repository={repository} />
          <h4>{describeCount(skills.length)}</h4>
          {skills.length > 0 && (
            <ul className="skills">
              {skills.map((skill) => (
                <li key={skill.id}>
                  <a id={`repo-skill-${skill.id}`} href={`#${sessionKey()}/${skill.id}`}>
                    {skill.name}
                  </a>
                  {skill.installations.length === 0 && (
                    <span className="note">
                      not installed ·{' '}
                      {skill.realPath.slice(repository.path.length + 1) ||
                        'the repository itself'}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </article>
  );
}

const describeCount = (count: number) =>
  count === 0
    ? 'No skills in this repository'
    : count === 1
      ? '1 skill'
      : `${count} skills`;
