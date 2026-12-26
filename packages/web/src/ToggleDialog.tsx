import type { LoadedSkill, Override, Skill } from '@harnessia/core';
import { useCallback, useEffect, useState } from 'react';
import { Modal } from './Modal';
import { request } from './request';

interface Props {
  repository: string;
  /** The skill as it was when its button was pressed. */
  skill: Skill;
  turnOn: boolean;
  /** Those with its name: the settings do not tell them apart. */
  affected: LoadedSkill[];
  onRescan: () => Promise<void>;
  onClose: () => void;
}

/** Shows what turning a skill on or off writes, does it if asked to, and can undo it. */
export function ToggleDialog(props: Props) {
  const { repository, skill, turnOn, affected, onRescan, onClose } = props;
  const [phase, setPhase] = useState<'ask' | 'saving' | 'done' | 'undone'>('ask');
  /** What the file says now. */
  const [current, setCurrent] = useState<Override>();
  /** What it said before the change. */
  const [before, setBefore] = useState<Override>();
  const [error, setError] = useState<string>();
  const value = turnOn ? 'on' : 'off';
  const url = `/api/repositories/${repository}/skills/${skill.id}/override`;

  const review = useCallback(async () => {
    setError(undefined);
    setCurrent(undefined);
    setPhase('ask');
    const answer = await request<Override>('GET', url);
    if ('error' in answer) setError(answer.error);
    else setCurrent(answer);
  }, [url]);
  useEffect(() => {
    review();
  }, [review]);

  async function save(next: string | null, end: 'done' | 'undone') {
    if (!current) return;
    setPhase('saving');
    const { seen } = current;
    const answer = await request<Override>('PUT', url, { value: next, seen });
    if ('error' in answer) setError(answer.error);
    else {
      setBefore(current);
      setCurrent(answer);
    }
    await onRescan();
    setPhase(end);
  }

  const title = `Turn ${value} ${skill.name}`;
  return (
    <Modal
      title={title}
      phase={phase}
      isBusy={phase === 'saving'}
      onClose={onClose}
      actions={(close) =>
        phase !== 'saving' && (
          <>
            <button type="button" className="toggle" onClick={close}>
              {phase === 'ask' ? 'Cancel' : 'Close'}
            </button>
            {error && (
              <button type="button" onClick={review}>
                Review again
              </button>
            )}
            {!error && phase === 'ask' && current && (
              <button type="button" onClick={() => save(value, 'done')}>
                Turn {value}
              </button>
            )}
            {!error && phase === 'done' && (
              <button
                type="button"
                className="toggle"
                onClick={() => save(before?.value ?? null, 'undone')}
              >
                Undo
              </button>
            )}
          </>
        )
      }
    >
      {phase === 'ask' && current && (
        <>
          <p>
            It only affects you, and only in this repository. Harnessia will write this in
            your settings of Claude Code:
          </p>
          <p>
            <code>{current.file}</code>
          </p>
          <dl>
            <dt>Now</dt>
            <dd>
              <code>{describeEntry(skill.name, current.value)}</code>
            </dd>
            <dt>After</dt>
            <dd>
              <code>{describeEntry(skill.name, value)}</code>
            </dd>
          </dl>
          {affected.length > 1 && (
            <>
              <p>These skills have the same name, and all of them change:</p>
              <ul>
                {affected.map(({ skill: id, scope, folder }) => (
                  <li key={`${id} ${scope} ${folder}`}>
                    {skill.name} · {scope}
                    {folder && ` · ${folder}`}
                  </li>
                ))}
              </ul>
            </>
          )}
          {current.toIgnore && (
            <p>
              Git does not ignore this file, so a commit could share it. To keep it to
              yourself, add this line to <code>.gitignore</code>:{' '}
              <code>{current.toIgnore}</code>
            </p>
          )}
        </>
      )}
      <p role="status" aria-label={title} className="check">
        {error ??
          {
            ask: current ? '' : 'Reading your settings…',
            saving: 'Saving…',
            done: `${skill.name} is ${value} in this repository`,
            undone: `Undone: ${skill.name} is as it was before`,
          }[phase]}
      </p>
    </Modal>
  );
}

const describeEntry = (name: string, value?: string) =>
  value ? `"${name}": "${value}"` : 'Not in the file';
