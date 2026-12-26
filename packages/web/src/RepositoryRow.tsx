import type { Repository } from '@harnessia/core';
import { sessionKey } from './api';
import { describeProgress } from './describeProgress';
import { describeSkills } from './describeSkills';
import { formatAge } from './formatAge';
import { Sparkline } from './Sparkline';
import { StatusDot } from './StatusDot';
import type { Check } from './useChecks';

interface Props {
  repository: Repository;
  check?: Check;
  isOpen: boolean;
  gitMissing: boolean;
  scannedAt: string;
}

export function RepositoryRow({
  repository,
  check,
  isOpen,
  gitMissing,
  scannedAt,
}: Props) {
  const { id, name, state, skills } = repository;
  const facts = [
    state && (state.commit ? formatAge(state.commit.date, scannedAt) : 'No commits yet'),
    !state && !gitMissing && 'Git could not read it',
    check && describeProgress(check),
    state?.modified && 'Uncommitted changes',
    skills.length > 0 && describeSkills(skills.length),
  ];

  return (
    <li>
      <a
        id={`repository-${id}`}
        className="row"
        href={`#${sessionKey()}/repo/${id}`}
        aria-current={isOpen || undefined}
      >
        <StatusDot check={check} modified={state?.modified} />
        <span>
          <strong>{name}</strong>{' '}
          <span className="note">{facts.filter(Boolean).join(' · ')}</span>
        </span>
        {state?.activity && <Sparkline activity={state.activity} />}
      </a>
    </li>
  );
}
