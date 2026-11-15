import { useEffect, useState } from 'react';
import { getFunnelFormOptions, type FunnelFormOptions } from '../api/funnel';
import { useAuth } from '../auth/AuthContext';

/**
 * Funnel Phase 5 — the bank list and the drop-out reasons a form needs. Read only when a form that
 * uses them can be opened (`enabled`), and read afresh each time, because the Controller can edit
 * both lists at any moment. A failed read leaves `options` empty: the form then shows what it can,
 * and the server's own answer decides.
 */
export interface FormOptionsState {
  status: 'idle' | 'loading' | 'ready' | 'failed';
  options: FunnelFormOptions | null;
}

export function useFormOptions(enabled: boolean): FormOptionsState {
  const { callApi, status: authStatus } = useAuth();
  const [state, setState] = useState<FormOptionsState>({ status: 'idle', options: null });

  useEffect(() => {
    if (!enabled || authStatus !== 'authenticated') return;
    let cancelled = false;
    setState((current) => ({ ...current, status: 'loading' }));
    callApi((token) => getFunnelFormOptions(token))
      .then((options) => {
        if (!cancelled) setState({ status: 'ready', options });
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'failed', options: null });
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, authStatus, callApi]);

  return enabled ? state : { status: 'idle', options: null };
}

/** The drop-out reasons in the order the form shows them: the "after yes" six first, then the rest. */
export function orderedLeakReasons(
  reasons: FunnelFormOptions['b6LeakReasons'],
): FunnelFormOptions['b6LeakReasons'] {
  return [
    ...reasons.filter((r) => r.list === 'after_yes'),
    ...reasons.filter((r) => r.list !== 'after_yes'),
  ];
}
