import type { SkillDocument } from '@harnessia/core';
import { useEffect, useState } from 'react';
import { keyHeader, NO_KEY, UNREACHABLE } from './api';

const FAILED = 'The skill could not be read. See your terminal for details.';

interface State {
  document?: SkillDocument;
  error?: string;
  gone?: boolean;
}

/** Reads the document again after every scan, keeping what it had if that fails. */
export function useSkillDocument(id: string, scannedAt: string) {
  const [state, setState] = useState<State>({});
  const [attempt, setAttempt] = useState(0);

  // `scannedAt` and `attempt` are only there to read again.
  useEffect(() => {
    const abort = new AbortController();
    const fail = (error: string) => setState(({ document }) => ({ document, error }));
    fetch(`/api/skills/${id}`, { headers: keyHeader(), signal: abort.signal })
      .then(async (response) => {
        if (response.status === 404) setState({ gone: true });
        else if (!response.ok) fail(response.status === 401 ? NO_KEY : FAILED);
        else setState({ document: (await response.json()) as SkillDocument });
      })
      .catch(() => {
        if (!abort.signal.aborted) fail(UNREACHABLE);
      });
    return () => abort.abort();
  }, [id, scannedAt, attempt]);

  return { ...state, retry: () => setAttempt((n) => n + 1) };
}
