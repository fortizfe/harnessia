import type {
  Agent,
  Repository,
  StartPart,
  StartPlan,
  StepResult,
} from '@harnessia/core';
import { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { request } from './request';
import { runSteps } from './runSteps';
import { StartFiles } from './StartFiles';
import { StartParts } from './StartParts';
import { UpdateSteps } from './UpdateSteps';

interface Props {
  repository: Repository;
  /** Those to start from. */
  others: Repository[];
  base?: string;
  agents: Agent[];
  onRescan: () => Promise<void>;
  onClose: () => void;
}

/** Chooses what to take from another repository, reviews what it does and does it. */
export function StartDialog({
  repository,
  others,
  base,
  agents,
  onRescan,
  onClose,
}: Props) {
  const [phase, setPhase] = useState<
    'choose' | 'rehearsing' | 'review' | 'running' | 'done'
  >('choose');
  const [source, setSource] = useState('');
  const [parts, setParts] = useState<StartPart[]>();
  const [chosen, setChosen] = useState(new Set<string>());
  const [targets, setTargets] = useState(
    () => new Set(agents.filter((one) => one.isConfigured).map(({ id }) => id)),
  );
  const [plan, setPlan] = useState<StartPlan & { id: string }>();
  const [results, setResults] = useState<StepResult[]>([]);
  const [error, setError] = useState<string>();
  /** What APM said when the review failed. */
  const [output, setOutput] = useState<string>();
  const url = `/api/repositories/${repository.id}/start/${source}`;

  useEffect(() => {
    if (!source) return;
    let isCurrent = true;
    request<StartPart[]>('GET', url).then((answer) => {
      if (!isCurrent) return;
      if ('error' in answer) setError(answer.error);
      else setParts(answer);
    });
    return () => {
      isCurrent = false;
    };
  }, [source, url]);

  function choose(id: string) {
    setSource(id);
    setParts(undefined);
    setChosen(new Set());
    setError(undefined);
    setOutput(undefined);
  }

  async function review() {
    setError(undefined);
    setOutput(undefined);
    setPhase('rehearsing');
    const answer = await request<StartPlan & { id: string; output?: string }>(
      'POST',
      url,
      {
        parts: [...chosen],
        agents: [...targets],
      },
    );
    if ('error' in answer) {
      setError(answer.error);
      setOutput((answer as { output?: string }).output);
      setPhase('choose');
      return;
    }
    setPlan(answer);
    setPhase('review');
  }

  async function run({ id, steps }: StartPlan & { id: string }) {
    setError(undefined);
    setResults([]);
    setPhase('running');
    setError(
      await runSteps(`/api/starts/${id}`, steps, (one) =>
        setResults((old) => [...old, one]),
      ),
    );
    await onRescan();
    setPhase('done');
  }

  const isBusy = phase === 'rehearsing' || phase === 'running';
  const isTaken = plan?.files.some(({ state }) => state === 'taken');
  const isReady = chosen.size > 0 && targets.size > 0;
  const hasFailed = Boolean(error) || results.some(({ ok }) => !ok);
  const written = results.at(-1)?.files ?? [];

  return (
    <Modal
      title={`Start ${repository.name}`}
      phase={phase}
      isBusy={isBusy}
      onClose={onClose}
      actions={(close) =>
        !isBusy && (
          <>
            <button type="button" className="toggle" onClick={close}>
              {phase === 'done' ? 'Close' : 'Cancel'}
            </button>
            {phase === 'choose' && parts && (
              <button type="button" disabled={!isReady} onClick={review}>
                Download and review
              </button>
            )}
            {phase === 'review' && (
              <button type="button" className="toggle" onClick={() => setPhase('choose')}>
                Back
              </button>
            )}
            {phase === 'review' && plan && !isTaken && (
              <button type="button" onClick={() => run(plan)}>
                Install
              </button>
            )}
            {phase === 'done' && hasFailed && plan && (
              <button type="button" onClick={() => run(plan)}>
                Try again
              </button>
            )}
          </>
        )
      }
    >
      {phase === 'choose' && (
        <>
          <p>
            <label htmlFor="start-from">Take from</label>{' '}
            <select
              id="start-from"
              value={source}
              onChange={(event) => choose(event.target.value)}
            >
              <option value="" disabled>
                Choose a repository
              </option>
              {others.map(({ id, name }) => (
                <option key={id} value={id}>
                  {id === base ? `${name} (team base)` : name}
                </option>
              ))}
            </select>
          </p>
          {parts && (
            <>
              <StartParts
                parts={parts}
                chosen={chosen}
                onChange={(id) => setChosen(toggle(chosen, id))}
              />
              <fieldset className="parts">
                <legend className="group">For these agents</legend>
                {agents.map(({ id, name }) => (
                  <label key={id} className="choice">
                    <input
                      type="checkbox"
                      checked={targets.has(id)}
                      onChange={() => setTargets(toggle(targets, id))}
                    />
                    {name}
                  </label>
                ))}
              </fieldset>
              <p>
                To review it, APM uses the network: it downloads what you choose from its
                repositories to a temporary folder. Nothing is written in{' '}
                {repository.name} yet.
              </p>
            </>
          )}
        </>
      )}
      {plan && phase !== 'choose' && phase !== 'rehearsing' && (
        <>
          <p>
            {phase === 'review'
              ? 'Harnessia will run these commands of APM, in this order:'
              : 'Commands of APM, in the order they run:'}
          </p>
          <UpdateSteps
            steps={plan.steps}
            results={results}
            isRunning={phase === 'running'}
          />
        </>
      )}
      {plan && phase === 'review' && (
        <>
          <StartFiles files={plan.files} />
          {isTaken && (
            <p className="attention">
              Some files are already there, and Harnessia does not replace them. Go back
              and leave out what brings them.
            </p>
          )}
        </>
      )}
      <p role="status" aria-label={`Start ${repository.name}`} className="check">
        {error ??
          {
            choose: source && !parts ? 'Reading the repository…' : '',
            rehearsing: 'Downloading to a temporary folder…',
            review: '',
            running: `Running ${Math.min(results.length + 1, plan?.steps.length ?? 1)} of ${plan?.steps.length}`,
            done: hasFailed
              ? 'It could not be completed'
              : `${repository.name} has its harness`,
          }[phase]}
      </p>
      {phase === 'done' && written.length > 0 && (
        <>
          <p>These files are new and not committed. Review them before you commit.</p>
          <StartFiles files={written.map((path) => ({ path, state: 'new' }))} />
        </>
      )}
      {((phase === 'review' && plan?.output) || output) && (
        <details>
          <summary>What APM says</summary>
          <pre className="said">{phase === 'review' ? plan?.output : output}</pre>
        </details>
      )}
      {phase === 'choose' && error && !parts && (
        <p>
          <a
            href="https://microsoft.github.io/apm/getting-started/installation/"
            target="_blank"
            rel="noreferrer"
          >
            How to install APM
          </a>
        </p>
      )}
    </Modal>
  );
}

function toggle(all: Set<string>, id: string): Set<string> {
  const next = new Set(all);
  if (!next.delete(id)) next.add(id);
  return next;
}
