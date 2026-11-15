import { useParams } from 'react-router-dom';
import { FunnelGate } from './FunnelGate';
import { FunnelPage } from './FunnelPage';
import { QueueView } from './QueueView';

/**
 * The route-level pages. `partyId` comes from the address, so the single-party page is a link
 * you can send someone — and the buyer file and the seller file link straight to it.
 */
export function SalesFunnelsPage() {
  const { buyerId } = useParams<{ buyerId: string }>();
  return (
    <FunnelGate>
      <FunnelPage side="buyers" partyId={buyerId ?? null} basePath="/sales/funnels" />
    </FunnelGate>
  );
}

export function PurchaseFunnelsPage() {
  const { sellerId } = useParams<{ sellerId: string }>();
  return (
    <FunnelGate>
      <FunnelPage side="sellers" partyId={sellerId ?? null} basePath="/purchase/funnels" />
    </FunnelGate>
  );
}

export function AccountsQueuePage() {
  return (
    <FunnelGate>
      <QueueView kind="accounts" />
    </FunnelGate>
  );
}

export function LogisticsQueuePage() {
  return (
    <FunnelGate>
      <QueueView kind="logistics" />
    </FunnelGate>
  );
}
