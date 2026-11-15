import { useEffect, useState } from 'react';
import { probeFunnelEnabled } from '../api/funnel';
import { useAuth } from '../auth/AuthContext';

/**
 * Funnel Phase 3 — whether to show the funnel pages and the links to them.
 *
 * The server's switch (FUNNEL_PAGES_ENABLED) is the only source: every funnel route answers 404
 * while it is off, so one probe per signed-in person tells the app. The answer is remembered for
 * that person for the session; anything but a clear "yes" keeps every entry hidden, so a person
 * who cannot read the funnel, or a server that is switched off, sees the app exactly as before.
 */
const answers = new Map<string, Promise<boolean>>();

/** Forgets what was learned — used by tests, and safe to call on sign-out. */
export function resetFunnelEnabledCache(): void {
  answers.clear();
}

export type FunnelStatus = 'unknown' | 'on' | 'off';

export function useFunnelStatus(): FunnelStatus {
  const { me, status, callApi } = useAuth();
  const [result, setResult] = useState<FunnelStatus>('unknown');
  const employeeId = me?.employeeId ?? null;

  useEffect(() => {
    if (status !== 'authenticated') {
      setResult('unknown');
      return;
    }
    const key = employeeId ?? 'anonymous';
    let asked = answers.get(key);
    if (!asked) {
      asked = callApi((token) => probeFunnelEnabled(token)).catch(() => false);
      answers.set(key, asked);
    }
    let cancelled = false;
    void asked.then((yes) => {
      if (!cancelled) setResult(yes ? 'on' : 'off');
    });
    return () => {
      cancelled = true;
    };
  }, [status, employeeId, callApi]);

  return result;
}

/** True only on a clear "yes": entries and links are drawn only then. */
export function useFunnelEnabled(): boolean {
  return useFunnelStatus() === 'on';
}
