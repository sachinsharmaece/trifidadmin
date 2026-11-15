import { useEffect, useState } from 'react';
import { getServerSwitches, type ServerSwitches } from '../api/funnel';
import { useAuth } from '../auth/AuthContext';

/**
 * Funnel Phase 5 — the server switches that change what a screen should draw.
 *
 * One read per signed-in person, remembered for the session. Until the server answers — or if it
 * cannot — every switch counts as OFF, so a screen draws exactly what it drew before the switch
 * existed. The server enforces each switch on its own; this only stops the app offering a button
 * the server would refuse.
 */
const OFF: ServerSwitches = {
  paymentMakerChecker: false,
  fileStorage: false,
  requireDocumentFiles: false,
};

const answers = new Map<string, Promise<ServerSwitches>>();

/** Forgets what was learned — used by tests, and safe to call on sign-out. */
export function resetSwitchesCache(): void {
  answers.clear();
}

export function useSwitches(): ServerSwitches {
  const { me, status, callApi } = useAuth();
  const [result, setResult] = useState<ServerSwitches>(OFF);
  const employeeId = me?.employeeId ?? null;

  useEffect(() => {
    if (status !== 'authenticated') {
      setResult(OFF);
      return;
    }
    const key = employeeId ?? 'anonymous';
    let asked = answers.get(key);
    if (!asked) {
      asked = callApi((token) => getServerSwitches(token)).catch(() => OFF);
      answers.set(key, asked);
    }
    let cancelled = false;
    void asked.then((switches) => {
      if (!cancelled) {
        setResult({
          paymentMakerChecker: switches.paymentMakerChecker === true,
          fileStorage: switches.fileStorage === true,
          requireDocumentFiles: switches.requireDocumentFiles === true,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [status, employeeId, callApi]);

  return result;
}
