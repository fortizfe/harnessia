import type { Repository } from '@harnessia/core';
import { type FormEvent, useState } from 'react';
import { request } from './request';

interface Props {
  repositories: Repository[];
  /** Id of the current one. */
  base?: string;
  isChosen: boolean;
  onRescan: () => Promise<void>;
}

/** Chooses the base of the team, or none. */
export function BaseForm({ repositories, base, isChosen, onRescan }: Props) {
  const [chosen, setChosen] = useState('');
  const [error, setError] = useState<string>();
  const [status, setStatus] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  async function save(repository: string | null) {
    if (isSaving) return;
    setIsSaving(true);
    setError(undefined);
    setStatus('');
    const answer = await request('PUT', '/api/base', { repository });
    if ('error' in (answer as object)) setError((answer as { error: string }).error);
    else {
      await onRescan();
      setChosen('');
      setStatus(repository ? 'Team base saved' : 'There is no team base now');
      // The button may be gone, and the focus with it.
      if (!repository) document.getElementById('base')?.focus();
    }
    setIsSaving(false);
  }

  return (
    <form
      className="base-form"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (chosen) save(chosen);
      }}
    >
      <label htmlFor="base">{isChosen ? 'Change it to' : 'Choose a repository'}</label>
      <select
        id="base"
        value={chosen}
        aria-describedby={error ? 'base-error' : undefined}
        onChange={(event) => setChosen(event.target.value)}
      >
        <option value="" disabled>
          Repository
        </option>
        {repositories
          .filter(({ id }) => id !== base)
          .map((one) => {
            const missing = findMissing(one);
            return (
              <option key={one.id} value={one.id} disabled={missing !== undefined}>
                {one.name}
                {missing && ` (${missing})`}
              </option>
            );
          })}
      </select>
      <button type="submit" disabled={!chosen} aria-disabled={isSaving}>
        Use as team base
      </button>
      {isChosen && (
        <button
          type="button"
          className="toggle"
          aria-disabled={isSaving}
          onClick={() => save(null)}
        >
          Stop using a base
        </button>
      )}
      {error && (
        <p id="base-error" className="problem" role="alert">
          {error}
        </p>
      )}
      <p className="count" role="status" aria-label="Team base">
        {status}
      </p>
    </form>
  );
}

/** The server also looks inside its `apm.yml`. */
function findMissing({ harness, url }: Repository): string | undefined {
  if (!harness.isStarted) return 'no apm.yml';
  return url ? undefined : 'no remote';
}
