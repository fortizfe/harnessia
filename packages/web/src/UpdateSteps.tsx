import type { StepResult, UpdateStep } from '@harnessia/core';

/** As it has to be typed in a terminal. */
const quote = (word: string) =>
  /^[\w@%+=:,./#-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`;

interface Props {
  steps: UpdateStep[];
  /** Of the first steps, as they end. */
  results: StepResult[];
  isRunning: boolean;
}

/** The commands of an update, and how each one went. */
export function UpdateSteps({ steps, results, isRunning }: Props) {
  return (
    <ol className="steps">
      {steps.map(({ command, folder }, i) => {
        const text = command.map(quote).join(' ');
        const result = results[i];
        return (
          <li key={`${text} ${folder}`}>
            <code>{text}</code>
            {folder && <span className="note">In {folder}</span>}
            {result && (
              <span className={result.ok ? undefined : 'attention'}>
                {result.ok ? '✓ ' : 'Failed: '}
                {result.message}
              </span>
            )}
            {isRunning && i === results.length && <span>Running…</span>}
          </li>
        );
      })}
    </ol>
  );
}
