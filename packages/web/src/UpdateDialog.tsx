import type { StepResult, Warning } from '@harnessia/core';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { runPluginUpdate } from './runPluginUpdate';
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
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const current = warnings.find((one) => one.plugin?.name === plugin.name)?.plugin;

  useEffect(() => dialog.current?.showModal(), []);
  // The buttons of the phase before are gone, and the focus would go with them.
  useEffect(() => title.current?.focus(), [phase]);

  if (!update) return null;
  const { steps } = update;

  async function start(chosen: NonNullable<typeof update>) {
    setPhase('running');
    setError(await runPluginUpdate(chosen, (one) => setResults((old) => [...old, one])));
    await onRescan();
    setPhase('done');
  }

  function review() {
    setUpdate(current?.update);
    setResults([]);
    setError(undefined);
    setPhase('ask');
  }

  const close = () => dialog.current?.close();
  // Outside of the view: it stays there if the browser goes to another one.
  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby="update-title"
      onClose={onClose}
      onCancel={(event) => {
        if (phase === 'running') event.preventDefault();
      }}
    >
      <h2 id="update-title" ref={title} tabIndex={-1}>
        Update {plugin.name}
      </h2>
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
      <div className="actions">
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
      </div>
    </dialog>,
    document.body,
  );
}

function describeEnd(results: StepResult[], isInConflict: boolean): string {
  const failed = results.filter(({ ok }) => !ok).length;
  if (failed > 0) return `${failed} of ${results.length} commands failed`;
  return isInConflict
    ? 'Every command worked, but the copies are still in different versions'
    : 'Every copy is in the same version';
}
