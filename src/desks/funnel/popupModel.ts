import type {
  AccountsQueueRow,
  FunnelRow,
  FunnelRowAction,
  FunnelSide,
  LogisticsQueueRow,
} from '../../api/funnel';
import { formatRupees } from '../../lib/labels';
import type { ActionRowContext } from './actionForms';

/**
 * What the in-flow popup shows, built once per desk from the row the server sent. The server has
 * already left out whatever that desk must not see (Phase 2's allow-list projections), so these
 * adapters only choose words and order — they never decide what is allowed.
 */
export interface PopupModel {
  title: string;
  /** The line under the title (the stage's own reading of the row). */
  subtitle: string | null;
  /** The shared header: label → value, in a fixed order. */
  items: Array<{ label: string; value: string }>;
  tags: string[];
  due: FunnelRow['due'];
  detail: string | null;
  actions: FunnelRowAction[];
  ctx: ActionRowContext;
}

const dash = '—';
const num = (value: number | null | undefined): string =>
  value === null || value === undefined ? dash : String(value);
const rupees = (paise: number | null | undefined): string =>
  paise === null || paise === undefined ? dash : formatRupees(paise);

function productText(product: FunnelRow['product']): string {
  return `${product.brand}${product.technical && product.technical !== '—' ? ` · ${product.technical}` : ''}`;
}

function boxesText(boxes: FunnelRow['boxes']): string {
  if (boxes.text) return boxes.text;
  const parts: string[] = [];
  if (boxes.wanted !== null) parts.push(`Wanted ${boxes.wanted}`);
  if (boxes.supplied !== null) parts.push(`supplying ${boxes.supplied}`);
  if (boxes.available !== null) parts.push(`${boxes.available} available`);
  return parts.length ? parts.join(', ') : dash;
}

function quantityItems(row: Pick<FunnelRow, 'quantity'>) {
  return [
    {
      label: 'MOQ',
      value: row.quantity.moqBoxes === null ? dash : `${row.quantity.moqBoxes} boxes`,
    },
    {
      label: 'Base units',
      value:
        row.quantity.lotBaseUnits === null
          ? dash
          : `${row.quantity.lotBaseUnits}${
              row.quantity.baseUnitsPerBox === null
                ? ''
                : ` (${row.quantity.baseUnitsPerBox} per box)`
            }`,
    },
  ];
}

/** A Sales or Purchase row: the shared header, with the rate labelled for the side. */
export function modelFromRow(row: FunnelRow, side: FunnelSide): PopupModel {
  const money = row.money;
  return {
    title: row.party?.firm ?? (side === 'buyers' ? 'Buyer' : 'Open demand'),
    subtitle: row.product.packLabel
      ? `${productText(row.product)} · ${row.product.packLabel}`
      : productText(row.product),
    items: [
      { label: side === 'buyers' ? 'Buyer' : 'Seller', value: row.party?.firm ?? dash },
      { label: 'Product', value: productText(row.product) },
      { label: 'Pack', value: row.product.packLabel ?? dash },
      { label: 'Expiry', value: row.expiry.text },
      ...quantityItems(row),
      { label: 'Boxes', value: boxesText(row.boxes) },
      {
        label: money?.label ?? (side === 'buyers' ? 'Our offer rate' : 'Seller net rate'),
        value: rupees(money?.ratePaise),
      },
      { label: 'Per-box rate', value: rupees(money?.perBoxPaise) },
      { label: 'Lot value', value: rupees(money?.lotValuePaise) },
    ],
    tags: row.tags,
    due: row.due,
    detail: row.detail,
    actions: row.actions,
    ctx: {
      kind: row.kind,
      ids: row.ids,
      party: row.party,
      boxes: row.boxes,
      quantity: row.quantity,
    },
  };
}

/** An Accounts queue row: both sides, with the amounts (DEC-034). */
export function modelFromAccounts(row: AccountsQueueRow): PopupModel {
  const m = row.money;
  return {
    title: `${row.buyer?.firm ?? dash} ⇄ ${row.seller?.firm ?? dash}`,
    subtitle: `${productText(row.product)}${row.product.packLabel ? ` · ${row.product.packLabel}` : ''}`,
    items: [
      { label: 'Buyer', value: row.buyer?.firm ?? dash },
      { label: 'Seller', value: row.seller?.firm ?? dash },
      { label: 'Product', value: productText(row.product) },
      { label: 'Pack', value: row.product.packLabel ?? dash },
      { label: 'Expiry', value: row.expiry.text },
      ...quantityItems(row),
      { label: 'Boxes', value: boxesText(row.boxes) },
      { label: 'Buyer rate', value: rupees(m.buyerRate?.ratePaise) },
      { label: 'Seller net rate', value: rupees(m.sellerNetRate?.ratePaise) },
      // A payment flagged for a refund check is a claim, not an order: the figure is what he said he sent.
      {
        label: row.kind === 'claim' ? 'Amount sent' : 'Order total',
        value: rupees(m.orderTotalPaise),
      },
    ],
    tags: row.tags,
    due: row.due,
    detail: row.detail,
    actions: row.actions,
    ctx: {
      kind: row.kind,
      ids: row.ids,
      party: row.buyer,
      boxes: row.boxes,
      quantity: row.quantity,
    },
  };
}

/** A Logistics queue row: goods, boxes, expiry, times and the town at each end — no firm, no money (BR-071). */
export function modelFromLogistics(row: LogisticsQueueRow): PopupModel {
  return {
    title: row.product.brand,
    subtitle: row.product.packLabel,
    items: [
      { label: 'Product', value: productText(row.product) },
      { label: 'Pack', value: row.product.packLabel ?? dash },
      { label: 'Boxes', value: num(row.boxes.count) },
      { label: 'Expiry', value: row.expiry.text },
      { label: 'From', value: row.fromTown ?? dash },
      { label: 'To', value: row.toTown ?? dash },
    ],
    tags: row.tags,
    due: row.due,
    detail: null,
    actions: row.actions,
    ctx: {
      kind: 'po',
      ids: row.ids,
      party: null,
      boxes: { wanted: null, supplied: row.boxes.count, available: null, text: null },
      quantity: { moqBoxes: null, baseUnitsPerBox: null, lotBaseUnits: null },
    },
  };
}
