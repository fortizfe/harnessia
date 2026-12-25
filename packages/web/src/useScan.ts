import type { ScanReport } from '@harnessia/core';
import { useCallback, useEffect, useRef, useState } from 'react';

const UNREACHABLE =
  'Could not reach Harnessia. Is it still running in your terminal? ' +
  'If you restarted it, open the new address.';
const NO_KEY =
  'This address has no valid access key. Open the address printed in your terminal.';
const FAILED = 'The scan failed. See your terminal for details.';

export function useScan() {
  const [report, setReport] = useState<ScanReport>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const response = await fetch('/api/scan', {
        headers: { 'X-Harnessia-Token': window.location.hash.slice(1) },
      });
      if (response.ok) {
        setReport((await response.json()) as ScanReport);
        setError(undefined);
      } else setError(response.status === 401 ? NO_KEY : FAILED);
    } catch {
      setError(UNREACHABLE);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);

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

  return { report, loading, error, refresh };
}
