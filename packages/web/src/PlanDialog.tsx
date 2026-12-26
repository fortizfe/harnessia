import type { StartPlan, StepResult } from '@harnessia/core';
import { type ReactNode, useState } from 'react';
import { Modal } from './Modal';
import { request } from './request';
import { runSteps } from './runSteps';
import { StartFiles } from './StartFiles';
import { UpdateSteps } from './UpdateSteps';

interface Props {
  title: string;
  /** Name of the repository that changes. */
  name: string;
  /** Where what is chosen is sent to be rehearsed. */
  url: string;
  body: object;
  /** Whether what is chosen can be reviewed. Without it, there is nothing to choose. */
  isReady?: boolean;
  /** What to say while it is chosen, and why it cannot be. */
  status?: string;
  problem?: string;
  /** What to say when it ends well. */
  done: string;
  onRescan: () => Promise<void>;
  onClose: () => void;
  /** To choose what to install. */
  children: ReactNode;
}

/** Reviews what APM would do with what is chosen, and does it. */
export function PlanDialog({
  title,
  name,
  url,
  body,
  isReady,
  status = '',
  problem,
  done,
  onRescan,
  onClose,
  children,
}: Props) {
  const [phase, setPhase] = useState<
    'choose' | 'rehearsing' | 'review' | 'running' | 'done'
  >('choose');
  const [plan, setPlan] = useState<StartPlan & { id: string }>();
  const [results, setResults] = useState<StepResult[]>([]);
  /** With what APM said, when it is the review that failed. */
  const [failure, setFailure] = useState<{
    url: string;
    error?: string;
    output?: string;
  }>();
  const { error = problem, output } = failure?.url === url ? failure : {};

  async function review() {
    setFailure(undefined);
    setPhase('rehearsing');
    const answer = await request<StartPlan & { id: string; output?: string }>(
      'POST',
      url,
      body,
    );
    if ('error' in answer) {
      setFailure({ url, ...(answer as { error: string; output?: string }) });
      setPhase('choose');
      return;
    }
    setPlan(answer);
    setPhase('review');
  }

  async function run({ id, steps }: StartPlan & { id: string }) {
    setFailure(undefined);
    setResults([]);
    setPhase('running');
    const reason = await runSteps(`/api/starts/${id}`, steps, (one) =>
      setResults((old) => [...old, one]),
    );
    setFailure({ url, error: reason });
    await onRescan();
    setPhase('done');
  }

  const isBusy = phase === 'rehearsing' || phase === 'running';
  const isTaken = plan?.files.some(({ state }) => state === 'taken');
  const hasFailed = Boolean(error) || results.some(({ ok }) => !ok);
  const paths = new Set(results.at(-1)?.files);
  const written = plan?.files.filter(({ path }) => paths.has(path)) ?? [];

  return (
    <Modal
      title={title}
      phase={phase}
      isBusy={isBusy}
      onClose={onClose}
      actions={(close) =>
        !isBusy && (
          <>
            <button type="button" className="toggle" onClick={close}>
              {phase === 'done' || isReady === undefined ? 'Close' : 'Cancel'}
            </button>
            {phase === 'choose' && isReady !== undefined && (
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
          {children}
          {isReady !== undefined && (
            <p>
              To review it, APM uses the network: it downloads what you choose from its
              repositories to a temporary folder. Nothing is written in {name} yet.
            </p>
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
      <p role="status" aria-label={title} className="check">
        {error ??
          {
            choose: status,
            rehearsing: 'Downloading to a temporary folder…',
            review: '',
            running: `Running ${Math.min(results.length + 1, plan?.steps.length ?? 1)} of ${plan?.steps.length}`,
            done: hasFailed ? 'It could not be completed' : done,
          }[phase]}
      </p>
      {phase === 'done' && written.length > 0 && (
        <>
          <p>These changes are not committed. Review them before you commit.</p>
          <StartFiles files={written} />
        </>
      )}
      {((phase === 'review' && plan?.output) || output) && (
        <details>
          <summary>What APM says</summary>
          <pre className="said">{phase === 'review' ? plan?.output : output}</pre>
        </details>
      )}
      {phase === 'choose' && /APM (is not installed|1\.0)/.test(error ?? '') && (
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
