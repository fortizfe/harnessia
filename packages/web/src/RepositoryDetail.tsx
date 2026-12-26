import type { Agent, Repository, Skill } from '@harnessia/core';
import { type RefObject, useLayoutEffect, useRef } from 'react';
import { ActivityChart } from './ActivityChart';
import { AttentionReasons } from './AttentionReasons';
import { sessionKey } from './api';
import { CheckStatus } from './CheckStatus';
import { describeSkills } from './describeSkills';
import { findReasons } from './findReasons';
import { HarnessParts } from './HarnessParts';
import { LoadedSkills } from './LoadedSkills';
import { PluginStates } from './PluginStates';
import { RepositoryFacts } from './RepositoryFacts';
import { SkillCosts } from './SkillCosts';
import { StartHarness } from './StartHarness';
import { Timeline } from './Timeline';
import type { Check } from './useChecks';

interface Props {
  /** Missing when the last scan no longer has it. */
  repository?: Repository;
  /** Its skills, installed or not. */
  skills: Skill[];
  /** By id. */
  allSkills: Map<string, Skill>;
  agents: Agent[];
  repositories: Repository[];
  /** Id of the base of the team. */
  base?: string;
  gitMissing: boolean;
  check?: Check;
  onCheck: (repository: Repository) => void;
  title: RefObject<HTMLHeadingElement | null>;
  scannedAt: string;
  onRescan: () => Promise<void>;
}

export function RepositoryDetail(props: Props) {
  const {
    repository,
    skills,
    allSkills,
    agents,
    repositories,
    base,
    gitMissing,
    check,
    onCheck,
    title,
    scannedAt,
    onRescan,
  } = props;
  const article = useRef<HTMLElement>(null);
  const id = repository?.id;
  const reasons = repository ? findReasons(repository, check) : [];
  const dated = skills.flatMap(({ id, name, version }) =>
    // Other versions have no date.
    version?.date
      ? {
          id,
          name,
          date: version.date,
          href: `#${sessionKey()}/${id}`,
          facts: version.modified ? ['Uncommitted changes'] : [],
          modified: version.modified,
        }
      : [],
  );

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
          {reasons.length > 0 && (
            <AttentionReasons repository={repository} check={check} reasons={reasons} />
          )}
          {/* Unless it is already one of the reasons. */}
          {check && reasons.every((reason) => reason === 'changes') && (
            <CheckStatus check={check} />
          )}
          {!repository.state && !gitMissing && (
            <p className="attention">Git could not read this repository.</p>
          )}
          {repository.state?.commit && (
            <>
              <h4>Commits per week</h4>
              {repository.state.activity ? (
                <ActivityChart activity={repository.state.activity} now={scannedAt} />
              ) : (
                <p className="count">Commits could not be counted.</p>
              )}
            </>
          )}
          <StartHarness
            key={`start ${repository.id}`}
            repository={repository}
            repositories={repositories}
            base={base}
            agents={agents}
            onRescan={onRescan}
          />
          <LoadedSkills
            key={repository.id}
            repository={repository.id}
            agents={agents}
            loaded={repository.loaded}
            skills={allSkills}
            onRescan={onRescan}
          />
          <PluginStates
            key={`plugins ${repository.id}`}
            repository={repository.id}
            plugins={repository.harness.plugins}
            loaded={repository.loaded}
            skills={allSkills}
            onRescan={onRescan}
          />
          <SkillCosts
            agents={agents}
            loaded={repository.loaded}
            skills={allSkills}
            now={scannedAt}
          />
          <HarnessParts
            agents={agents}
            harness={repository.harness}
            root={repository.path}
          />
          <h4>
            {skills.length === 0
              ? 'No skills in this repository'
              : `${describeSkills(skills.length)} in this repository`}
          </h4>
          {dated.length > 0 && <Timeline items={dated} now={scannedAt} />}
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
          <RepositoryFacts repository={repository} />
        </>
      )}
    </article>
  );
}
