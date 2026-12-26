import type { Agent, Repository, StartPart } from '@harnessia/core';
import { useEffect, useState } from 'react';
import { PlanDialog } from './PlanDialog';
import { request } from './request';
import { StartParts } from './StartParts';
import { toggle } from './toggle';

interface Props {
  repository: Repository;
  /** Those to start from. */
  others: Repository[];
  base?: string;
  agents: Agent[];
  onRescan: () => Promise<void>;
  onClose: () => void;
}

/** Chooses what to take from another repository. */
export function StartDialog({
  repository,
  others,
  base,
  agents,
  onRescan,
  onClose,
}: Props) {
  const [source, setSource] = useState('');
  const [parts, setParts] = useState<StartPart[]>();
  const [problem, setProblem] = useState<string>();
  const [chosen, setChosen] = useState(new Set<string>());
  const [targets, setTargets] = useState(
    () => new Set(agents.filter((one) => one.isConfigured).map(({ id }) => id)),
  );
  const url = `/api/repositories/${repository.id}/start/${source}`;

  useEffect(() => {
    if (!source) return;
    let isCurrent = true;
    request<StartPart[]>('GET', url).then((answer) => {
      if (!isCurrent) return;
      if ('error' in answer) setProblem(answer.error);
      else setParts(answer);
    });
    return () => {
      isCurrent = false;
    };
  }, [source, url]);

  function choose(id: string) {
    setSource(id);
    setParts(undefined);
    setProblem(undefined);
    setChosen(new Set());
  }

  return (
    <PlanDialog
      title={`Start ${repository.name}`}
      name={repository.name}
      url={url}
      body={{ parts: [...chosen], agents: [...targets] }}
      isReady={parts && chosen.size > 0 && targets.size > 0}
      status={source && !parts ? 'Reading the repository…' : ''}
      problem={problem}
      done={`${repository.name} has its harness`}
      onRescan={onRescan}
      onClose={onClose}
    >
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
        </>
      )}
    </PlanDialog>
  );
}
