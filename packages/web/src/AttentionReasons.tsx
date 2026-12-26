import type { Repository } from '@harnessia/core';
import { ChangedFiles } from './ChangedFiles';
import { CheckStatus } from './CheckStatus';
import type { Reason } from './findReasons';
import type { Check } from './useChecks';

interface Props {
  repository: Repository;
  check?: Check;
  reasons: Reason[];
}

const STEPS: Record<Reason, string> = {
  changes: 'Commit them, or discard them if you do not need them.',
  updates: 'Run git pull in this repository to get them.',
  unreachable:
    'Make sure that you are online and that your Git credentials work for this remote, and check again.',
  failed: 'Press Check to try again.',
};

/** Why a repository needs attention and what to do about it. */
export function AttentionReasons({ repository, check, reasons }: Props) {
  const changes = repository.state?.changes;

  // Nothing here takes the focus, so it is not lost when a reason goes away.
  return (
    <section className="reasons" aria-labelledby="reasons">
      <h4 id="reasons">Needs attention</h4>
      <ul>
        {reasons.map((reason) => (
          <li key={reason}>
            {reason !== 'changes' && check && <CheckStatus check={check} />}
            {reason === 'changes' && changes && (
              <p className="check attention">
                {changes.total === 1
                  ? '1 uncommitted change'
                  : `${changes.total} uncommitted changes`}
              </p>
            )}
            <p>{STEPS[reason]}</p>
            {reason === 'changes' && changes && <ChangedFiles {...changes} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
