import type { PluginState, SkillState, StepResult, UpdateStep } from '@harnessia/core';
import { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { request } from './request';
import { UpdateSteps } from './UpdateSteps';

interface Props {
  repository: string;
  /** The plugin as it was when its button was pressed. */
  plugin: PluginState;
  /** That of the last scan. */
  state?: SkillState;
  /** Names of those it brings. */
  skills: string[];
  onRescan: () => Promise<void>;
  onClose: () => void;
}

/** Shows the command that turns a plugin on or off, runs it if asked to and says how it went. */
export function PluginDialog(props: Props) {
  const { repository, plugin, state, skills, onRescan, onClose } = props;
  const [turnOn, setTurnOn] = useState(plugin.state === 'off');
  const [phase, setPhase] = useState<'ask' | 'running' | 'done'>('ask');
  const [step, setStep] = useState<UpdateStep>();
  const [result, setResult] = useState<StepResult>();
  const [error, setError] = useState<string>();
  const value = turnOn ? 'on' : 'off';
  const action = turnOn ? 'enable' : 'disable';
  const url = `/api/repositories/${repository}/plugins/${encodeURIComponent(plugin.name)}/${action}`;

  useEffect(() => {
    request<UpdateStep>('GET', url).then((answer) => {
      if ('error' in answer) setError(answer.error);
      else setStep(answer);
    });
  }, [url]);

  async function run() {
    setPhase('running');
    const answer = await request<StepResult>('POST', url);
    if ('error' in answer) setError(answer.error);
    else setResult(answer);
    await onRescan();
    setPhase('done');
  }

  /** The opposite is another command, to be confirmed too. */
  function goBack() {
    setStep(undefined);
    setResult(undefined);
    setTurnOn(!turnOn);
    setPhase('ask');
  }

  const title = `Turn ${value} ${plugin.name}`;
  const isDone = phase === 'done' && state === value;
  return (
    <Modal
      title={title}
      phase={`${phase} ${value}`}
      isBusy={phase === 'running'}
      onClose={onClose}
      actions={(close) =>
        phase !== 'running' && (
          <>
            <button type="button" className="toggle" onClick={close}>
              {phase === 'ask' ? 'Cancel' : 'Close'}
            </button>
            {phase === 'ask' && step && (
              <button type="button" onClick={run}>
                Turn {value}
              </button>
            )}
            {isDone && (
              <button type="button" className="toggle" onClick={goBack}>
                Turn it {turnOn ? 'off' : 'on'} again
              </button>
            )}
          </>
        )
      }
    >
      <p>
        {phase === 'ask'
          ? 'It only affects you, and only in this repository. Harnessia will run this command of Claude Code:'
          : 'Command of Claude Code:'}
      </p>
      {step && (
        <UpdateSteps
          steps={[step]}
          results={result ? [result] : []}
          isRunning={phase === 'running'}
        />
      )}
      {phase === 'ask' && skills.length > 0 && (
        <p>
          Skills that turn {value}: {skills.join(', ')}
        </p>
      )}
      <p role="status" aria-label={title} className="check">
        {error ??
          (phase === 'done' &&
            (isDone
              ? `${plugin.name} is ${value} in this repository`
              : result?.ok
                ? `The command worked, but other settings keep ${plugin.name} as it was`
                : `${plugin.name} has not changed`))}
      </p>
      {isDone && <p>Restart Claude Code to use the change.</p>}
    </Modal>
  );
}
