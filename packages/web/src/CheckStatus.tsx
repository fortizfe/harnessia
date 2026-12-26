import { describeCheck } from './describeCheck';
import { describeProgress } from './describeProgress';
import type { Check } from './useChecks';

export function CheckStatus({ check }: { check: Check }) {
  if ('pending' in check) return <p className="check">{describeProgress(check)}</p>;
  const { result, error } = check;
  if (!result) return <p className="check attention">{error}</p>;

  const time = new Date(result.checkedAt).toLocaleTimeString('en-GB');
  return (
    <p className={result.status === 'up-to-date' ? 'check' : 'check attention'}>
      {describeCheck(result.status)} · checked at {time}
      {result.reason && <span className="note">{result.reason}</span>}
    </p>
  );
}
