import type { ScanReport } from '@harnessia/core';
import { useCallback, useEffect, useRef, useState } from 'react';

const UNREACHABLE =
  'Could not reach Harnessia. Is it still running in your terminal? ' +
  'If you restarted it, open the new address.';
const NO_KEY =
  'This address has no valid access key. Open the address printed in your terminal.';
const FAILED = 'The scan failed. See your terminal for details.';

const key = () => ({ 'X-Harnessia-Token': window.location.hash.slice(1) });

export function useScan() {
  const [report, setReport] = useState<ScanReport>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const busy = useRef(false);
  const last = useRef(0);

  const load = useCallback(async () => {
    last.current += 1;
    const own = last.current;
    // Only the last scan counts: an older one may not know a change of folders.
    const isLast = () => own === last.current;
    busy.current = true;
    setLoading(true);
    try {
      const response = await fetch('/api/scan', { headers: key() });
      const body = response.ok ? ((await response.json()) as ScanReport) : undefined;
      if (!isLast()) return;
      if (body) setReport(body);
      setError(body ? undefined : response.status === 401 ? NO_KEY : FAILED);
    } catch {
      if (isLast()) setError(UNREACHABLE);
    } finally {
      if (isLast()) {
        busy.current = false;
        setLoading(false);
      }
    }
  }, []);

  const refresh = useCallback(() => {
    if (!busy.current) load();
  }, [load]);

  /** Adds or removes a search folder and scans again. Gives the reason if it is refused. */
  const changeFolder = useCallback(
    async (method: 'POST' | 'DELETE', path: string): Promise<string | undefined> => {
      try {
        const response = await fetch('/api/folders', {
          method,
          headers: { ...key(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ path }),
        });
        if (!response.ok) return (await response.json()).error;
      } catch {
        return UNREACHABLE;
      }
      load();
      return undefined;
    },
    [load],
  );

  useEffect(() => {
    refresh();
    const onReturn = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    window.addEventListener('focus', onReturn);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener('focus', onReturn);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, [refresh]);

  return { report, loading, error, refresh, changeFolder };
}
