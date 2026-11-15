import { newIdempotencyKey } from '../lib/idempotency';
import { apiFetch } from './client';
import { ApiError } from './errors';

/**
 * Funnel Phase 3 — the funnel read model (trifidserverapp `modules/funnel`, API-255 … API-263).
 * The server decides what a desk may see and which actions are live; this file only carries the
 * shapes. Everything is off (404) until the server's FUNNEL_PAGES_ENABLED is on.
 */

export type FunnelSide = 'buyers' | 'sellers';

export interface FunnelStageCount {
  key: string;
  label: string;
  meaning: string;
  /** False where the records cannot tell the stage apart (b1, b2): shown as "not tracked", never 0. */
  tracked: boolean;
  note: string | null;
  needsParty: boolean;
  windowed: boolean;
  count: number | null;
  /** Rows past a due time — only where a clock exists today. */
  late: number | null;
}

export interface FunnelCounts {
  funnel: FunnelSide;
  partyId: string | null;
  /** Whose funnel it is, when one party is picked. */
  party: { id: string; firm: string } | null;
  asOf: string;
  stages: FunnelStageCount[];
}

/** Where an action takes the trade: a stage, `'out'` (it leaves that side), or absent. */
export interface FunnelMoves {
  buyerStage?: string;
  sellerStage?: string;
}

export interface FunnelRowAction {
  key: string;
  label: string;
  owner: { desk: string; label: string };
  state: 'live' | 'disabled' | 'unavailable';
  reason: string | null;
  /** The existing endpoint to call — only on a live action. */
  call: { method: string; path: string } | null;
  moves: FunnelMoves | null;
}

export interface FunnelMoney {
  label: string;
  ratePaise: number;
  perBoxPaise: number | null;
  lotValuePaise: number | null;
}

export interface FunnelRow {
  rowId: string;
  stage: string;
  kind: string;
  party: { id: string; counterpartyId: string; firm: string } | null;
  product: { productId: string | null; brand: string; technical: string; packLabel: string | null };
  boxes: {
    wanted: number | null;
    supplied: number | null;
    available: number | null;
    text: string | null;
  };
  expiry: { exact: string | null; band: string | null; text: string };
  quantity: {
    moqBoxes: number | null;
    baseUnitsPerBox: number | null;
    lotBaseUnits: number | null;
  };
  money: FunnelMoney | null;
  /** `label` is the clock's name in words, from the server — the app keeps no list of its own. */
  due: { kind: string; label: string; at: string; late: boolean } | null;
  late: boolean;
  tags: string[];
  detail: string | null;
  ids: Record<string, string | undefined>;
  actions: FunnelRowAction[];
}

export interface FunnelRows {
  stage: { key: string; label: string; tracked: boolean; note: string | null };
  partyId: string | null;
  page: number;
  pageSize: number;
  count: number;
  late: number;
  rows: FunnelRow[];
}

export interface FunnelParty {
  id: string;
  firm: string;
  town: string | null;
}

export interface QueueStep {
  key: string;
  label: string;
  count: number;
  late: number;
}

/** A row in the Accounts queue: both sides, with amounts (DEC-034). */
export interface AccountsQueueRow extends Omit<FunnelRow, 'party' | 'money'> {
  step: { key: string; label: string };
  buyer: { id: string; counterpartyId: string; firm: string } | null;
  seller: { id: string; counterpartyId: string; firm: string } | null;
  money: {
    buyerRate: FunnelMoney | null;
    sellerNetRate: FunnelMoney | null;
    orderTotalPaise: number | null;
  };
}

/** A row in the Logistics queue: movement only — no firm, no money (BR-071). */
export interface LogisticsQueueRow {
  rowId: string;
  step: { key: string; label: string };
  product: FunnelRow['product'];
  boxes: { count: number | null };
  expiry: FunnelRow['expiry'];
  fromTown: string | null;
  toTown: string | null;
  due: FunnelRow['due'];
  late: boolean;
  tags: string[];
  actions: FunnelRowAction[];
  ids: Record<string, string | undefined>;
}

export interface FunnelQueue<Row> {
  asOf: string;
  steps: QueueStep[];
  step: string | null;
  page: number;
  pageSize: number;
  count: number;
  rows: Row[];
}

const q = (params: Record<string, string | number | undefined | null>): string => {
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== null && v !== '',
  );
  if (entries.length === 0) return '';
  return `?${entries.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&')}`;
};

export function getFunnelCounts(
  accessToken: string,
  side: FunnelSide,
  partyId?: string | null,
): Promise<FunnelCounts> {
  return apiFetch(`/staff/funnel/${side}${q({ partyId })}`, { accessToken });
}

export function getFunnelRows(
  accessToken: string,
  side: FunnelSide,
  stage: string,
  options: { partyId?: string | null; page?: number; pageSize?: number } = {},
): Promise<FunnelRows> {
  return apiFetch(
    `/staff/funnel/${side}/${stage}/rows${q({
      partyId: options.partyId,
      page: options.page,
      pageSize: options.pageSize,
    })}`,
    { accessToken },
  );
}

export function searchFunnelParties(
  accessToken: string,
  side: FunnelSide,
  text: string,
): Promise<FunnelParty[]> {
  return apiFetch(`/staff/funnel/${side}/parties${q({ q: text })}`, { accessToken });
}

export function getAccountsQueue(
  accessToken: string,
  options: { step?: string | null; page?: number; pageSize?: number } = {},
): Promise<FunnelQueue<AccountsQueueRow>> {
  return apiFetch(`/staff/funnel/accounts${q(options)}`, { accessToken });
}

export function getLogisticsQueue(
  accessToken: string,
  options: { step?: string | null; page?: number; pageSize?: number } = {},
): Promise<FunnelQueue<LogisticsQueueRow>> {
  return apiFetch(`/staff/funnel/logistics${q(options)}`, { accessToken });
}

/**
 * Is the funnel switched on? The server answers 404 on every funnel route while
 * FUNNEL_PAGES_ENABLED is off, so the action specification (readable by every desk that has a
 * funnel) doubles as the probe. Any failure counts as off: the entries stay hidden.
 */
export async function probeFunnelEnabled(accessToken: string): Promise<boolean> {
  try {
    await apiFetch('/staff/funnel/actions', { accessToken });
    return true;
  } catch (error) {
    if (error instanceof ApiError) return false;
    return false;
  }
}

/**
 * Funnel Phase 5 — what the inline forms need that is data, not code: the TriFid bank accounts Sales
 * may pick for a payment, and the reasons for a buyer dropping out after yes. `paymentMakerChecker`
 * says whether Gate A is on, so the drop-out form knows to ask for a coded reason.
 */
export interface FunnelFormOptions {
  paymentMakerChecker: boolean;
  banks: Array<{ id: string; label: string; bankName: string; accountLast4: string }>;
  b6LeakReasons: Array<{ code: string; label: string; list: 'after_yes' | 'standard' }>;
}

export function getFunnelFormOptions(accessToken: string): Promise<FunnelFormOptions> {
  return apiFetch('/staff/funnel/form-options', { accessToken });
}

/** The server switches a screen needs to know about (booleans only). Off unless the server says on. */
export interface ServerSwitches {
  paymentMakerChecker: boolean;
  /** Funnel Phase 6 — can the server keep uploaded files at all? (Not in production, for now.) */
  fileStorage: boolean;
  /** Funnel Phase 6 — is a bill / Marg bill / dispatch photo required? Never true where files cannot be kept. */
  requireDocumentFiles: boolean;
}

export function getServerSwitches(accessToken: string): Promise<ServerSwitches> {
  return apiFetch('/staff/switches', { accessToken });
}

/**
 * Presses a live action: the method and path are the ones the SERVER put on the row (the existing
 * endpoint the desk's own button calls), so the funnel holds no second copy of any route. Every
 * state-changing call carries a fresh Idempotency-Key.
 */
export function callFunnelAction(
  accessToken: string,
  call: { method: string; path: string },
  body: unknown,
): Promise<unknown> {
  return apiFetch(call.path, {
    method: call.method as 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    body,
    accessToken,
    idempotencyKey: newIdempotencyKey(),
  });
}
