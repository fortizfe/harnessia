import type { StepResult, Warning } from '@harnessia/core';
import { useState } from 'react';
import { Modal } from './Modal';
import { runSteps } from './runSteps';
import { UpdateSteps } from './UpdateSteps';

interface Props {
  /** The plugin as it was when its button was pressed. */
  plugin: NonNullable<Warning['plugin']>;
  /** Those of the last scan: once it is solved, its own is gone. */
  warnings: Warning[];
  onRescan: () => Promise<void>;
  onClose: () => void;
}

/** Shows the commands that update a plugin, runs them if asked to and says how it went. */
export function UpdateDialog({ plugin, warnings, onRescan, onClose }: Props) {
  const [update, setUpdate] = useState(plugin.update);
  const [phase, setPhase] = useState<'ask' | 'running' | 'done'>('ask');
  const [results, setResults] = useState<StepResult[]>([]);
  const [error, setError] = useState<string>();
  const current = warnings.find((one) => one.plugin?.name === plugin.name)?.plugin;

  if (!update) return null;
  const { steps } = update;

  async function start(chosen: NonNullable<typeof update>) {
    setPhase('running');
    setError(
      await runSteps(`/api/plugins/${chosen.id}/update`, chosen.steps, (one) =>
        setResults((old) => [...old, one]),
      ),
    );
    await onRescan();
    setPhase('done');
  }

  function review() {
    setUpdate(current?.update);
    setResults([]);
    setError(undefined);
    setPhase('ask');
  }

  return (
    <Modal
      title={`Update ${plugin.name}`}
      phase={phase}
      isBusy={phase === 'running'}
      onClose={onClose}
      actions={(close) => (
        <>
          {phase === 'ask' && (
            <>
              <button type="button" className="toggle" onClick={close}>
                Cancel
              </button>
              <button type="button" onClick={() => start(update)}>
                Update
              </button>
            </>
          )}
          {phase === 'done' && (
            <>
              {current?.update && (
                <button type="button" className="toggle" onClick={review}>
                  Review and try again
                </button>
              )}
              <button type="button" onClick={close}>
                Close
              </button>
            </>
          )}
        </>
      )}
    >
      <p>
        {phase === 'ask'
          ? 'Harnessia will run these commands of Claude Code, in this order. They use the network and change your Claude Code plugins.'
          : 'Commands of Claude Code, in the order they run.'}
      </p>
      <UpdateSteps steps={steps} results={results} isRunning={phase === 'running'} />
      <p role="status" aria-label="Update" className="check">
        {phase === 'running' &&
          `Running ${Math.min(results.length + 1, steps.length)} of ${steps.length}`}
        {phase === 'done' && (error ?? describeEnd(results, Boolean(current)))}
      </p>
      {/* The first command only refreshes the marketplace. */}
      {phase === 'done' && results.slice(1).some(({ ok }) => ok) && (
        <p>Restart Claude Code to use what was updated.</p>
      )}
    </Modal>
  );
}

function describeEnd(results: StepResult[], isInConflict: boolean): string {
  const failed = results.filter(({ ok }) => !ok).length;
  if (failed > 0) return `${failed} of ${results.length} commands failed`;
  return isInConflict
    ? 'Every command worked, but the copies are still in different versions'
    : 'Every copy is in the same version';
}
