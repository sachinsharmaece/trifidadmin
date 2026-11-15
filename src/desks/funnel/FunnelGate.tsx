import type { ReactNode } from 'react';
import { EmptyState } from '../../components/ui/EmptyState';
import { Loader } from '../../components/ui/Loader';
import { useFunnelStatus } from '../../lib/useFunnelEnabled';

/**
 * Wraps a funnel page. While the server's FUNNEL_PAGES_ENABLED is off its routes answer 404 and
 * the navigation hides these pages; a person who types the address anyway is told, plainly, that
 * the page is not switched on — not shown a broken screen.
 */
export function FunnelGate({ children }: { children: ReactNode }) {
  const status = useFunnelStatus();
  if (status === 'unknown') return <Loader />;
  if (status === 'off') {
    return <EmptyState message="The funnel pages are not switched on yet." />;
  }
  return <>{children}</>;
}
