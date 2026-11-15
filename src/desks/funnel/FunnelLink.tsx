import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useFunnelEnabled } from '../../lib/useFunnelEnabled';

/**
 * A link to a funnel page that exists only while the server's funnel switch is on. Off, it
 * renders nothing at all, so the page it sits on is exactly what it was before.
 */
export function FunnelLink({ to, children }: { to: string; children: ReactNode }) {
  const enabled = useFunnelEnabled();
  if (!enabled) return null;
  return (
    <Link
      to={to}
      className="inline-flex min-h-11 items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
    >
      {children}
    </Link>
  );
}
