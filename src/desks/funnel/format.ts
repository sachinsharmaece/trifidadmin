import type { FunnelCounts, FunnelMoves, FunnelSide } from '../../api/funnel';
import { humanizeCode } from '../../lib/labels';

/**
 * Stage names, copied from trifidserverapp `modules/funnel/funnel.stages.ts` (the same kind of copy
 * as `lib/permissions.ts`). The page needs the OTHER side's names for the status line, and a Sales
 * user cannot read the Purchase funnel to learn them.
 */
export const STAGE_LABEL: Record<string, string> = {
  b0: 'On the board',
  b1: 'Viewing',
  b2: 'Inquiry',
  b3: 'Pending seller',
  b4: 'Send confirmation',
  b5: "Buyer's call",
  b6: 'Order confirmed',
  b7: 'Paid',
  b8: 'Billed',
  b9: 'Dispatch',
  b10: 'Delivered',
  b11: 'Complaints',
  x: 'Leakage',
  s0: 'Demand',
  s1: 'Confirmation',
  s2: 'Hold',
  s3: 'PO',
  s4: 'Billed',
  s5: 'Dispatched',
  s6: 'Payment',
};

const stageName = (key: string): string => STAGE_LABEL[key] ?? key;

/** "3 hours overdue", "due in 20 minutes" — only for a row that has a clock. */
export function dueText(due: { at: string; late: boolean }, now: number = Date.now()): string {
  const minutes = Math.round(Math.abs(new Date(due.at).getTime() - now) / 60_000);
  const span =
    minutes < 60
      ? `${minutes} minute${minutes === 1 ? '' : 's'}`
      : minutes < 60 * 48
        ? `${Math.round(minutes / 60)} hour${Math.round(minutes / 60) === 1 ? '' : 's'}`
        : `${Math.round(minutes / (60 * 24))} days`;
  return due.late ? `${span} overdue` : `due in ${span}`;
}

/** What the clock on a row is a clock of, in words. */
export const DUE_KIND_LABEL: Record<string, string> = {
  ask_life: 'Ask life',
  buyer_hold: 'Buyer’s hold',
  payment_window: 'Payment window',
  delivery_window: 'Delivery window',
  confirm_chase: 'Seller’s confirm chase',
  stock_hold: 'Seller’s stock hold',
  dispatch_due: 'Dispatch due',
};

/** A tag such as `waiting_for_marg_bill` as a person reads it. */
export const tagText = (tag: string): string => humanizeCode(tag);

/**
 * The one line under a page after an action: where the trade went on this side (read from the
 * real before-and-after counts) and on the other (from the server's action map — this desk
 * cannot read the other funnel).
 */
export function describeMove(args: {
  side: FunnelSide;
  before: FunnelCounts | null;
  after: FunnelCounts | null;
  moves: FunnelMoves | null;
  actionLabel: string;
}): { here: string | null; there: string | null; destination: string | null } {
  const { side, before, after, moves } = args;
  const hereKey = side === 'buyers' ? moves?.buyerStage : moves?.sellerStage;
  const thereKey = side === 'buyers' ? moves?.sellerStage : moves?.buyerStage;

  // This side: believe the counts, not the map.
  let from: string | null = null;
  let to: string | null = null;
  if (before && after) {
    for (const stage of after.stages) {
      const was = before.stages.find((s) => s.key === stage.key)?.count ?? null;
      if (stage.count === null || was === null) continue;
      if (stage.count > was && !to) to = stage.key;
      if (stage.count < was && !from) from = stage.key;
    }
  }
  let here: string | null;
  if (from && to) here = `${stageName(from)} → ${stageName(to)}`;
  else if (to) here = `→ ${stageName(to)}`;
  else if (from) here = `Left ${stageName(from)}`;
  else if (hereKey === 'out') here = 'Left the funnel';
  else if (hereKey) here = `→ ${stageName(hereKey)}`;
  else here = null;

  const there = !thereKey
    ? null
    : thereKey === 'out'
      ? 'Leaves that side'
      : `→ ${stageName(thereKey)}`;

  const destination = to ?? (hereKey && hereKey !== 'out' ? hereKey : null);
  return { here, there, destination };
}
