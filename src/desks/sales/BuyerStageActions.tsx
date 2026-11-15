import { useEffect, useState, type ReactNode } from 'react';
import { ActionModal, ActionRefused, errorText, useAction } from '../../components/ActionModal';
import { DocumentField, useFileMissing } from '../../components/DocumentField';
import {
  proxyAcceptAskFill,
  proxyDeclineAsk,
  proxyPoolChange,
  proxyPoolWithdraw,
  proxyWantsIt,
} from '../../api/proxy';
import {
  cancelUnpaidOrder,
  decideRateChange,
  dispatchOrder,
  getSalesBoardForBuyer,
  giveRateOnAsk,
  markOrderBilled,
  markOrderDelivered,
  markOrderPaid,
  RATE_CHANGE_REASONS,
  skipOrderToBilled,
  withdrawRateChange,
  type BoardForBuyerLine,
  type BoardForBuyerProduct,
  type BuyerFileLiveQuote,
  type BuyerFileOpenAsk,
  type BuyerFileRateChange,
  type RateChangeReason,
  type SalesOrderRow,
} from '../../api/sales';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input, Select } from '../../components/ui/Input';
import { PERMISSIONS } from '../../lib/permissions';
import { orderedLeakReasons, useFormOptions } from '../../lib/useFormOptions';
import { useSwitches } from '../../lib/useSwitches';
import { deliveryBandLabel, expiryBandLabel, formatRupees, moqBandLabel } from '../../lib/labels';

/**
 * Buyer file stage buttons — Sales moving one enquiry to its next section by hand.
 * Every button opens a small form with the mandatory call note, then calls the same
 * endpoint the normal flow uses; the page refetches and the row appears in its new section.
 */

/**
 * On the board → Waiting on the seller. 29 Oct — the line is a listed offer, so he is put on it
 * (a pile request the seller confirms on Purchase → Confirmations), or into its pool when he
 * wants fewer than its minimum order. It is never an ask: an ask is only for what is not listed.
 */
export function HeWantsItButton({
  line,
  counterpartyId,
  direction,
  onDone,
  notApproved = false,
  poolOnly = false,
}: {
  line: BoardForBuyerLine;
  counterpartyId: string;
  /** Incoming/Outgoing, when raised on the call page — for the call history. */
  direction?: 'in' | 'out';
  onDone: () => void;
  /** 1 Nov — he is not approved yet, so no order could be made for him. */
  notApproved?: boolean;
  /** 2 Nov — the seller has answered this line, so only the pool (fewer than its minimum) is open. */
  poolOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [qty, setQty] = useState('');
  const parsedQty = Number(qty);
  const qtyOk = Number.isInteger(parsedQty) && parsedQty >= 1;
  const submit = useAction(async (token, callNote) => {
    const placed = await proxyWantsIt(token, line.listingLineId, {
      buyerCounterpartyId: counterpartyId,
      qty: parsedQty,
      callNote,
      ...(direction ? { direction } : {}),
    });
    return placed.kind === 'pool'
      ? 'Added to the pool for this offer.'
      : 'Sent to the seller to confirm — under Waiting on the seller.';
  }, onDone);
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        disabled={notApproved}
        title={notApproved ? 'Approve him in Registrations first.' : undefined}
        onClick={() => setOpen(true)}
      >
        He wants it
      </Button>
      <ActionModal
        open={open}
        title="He wants it"
        submitLabel="Put him on this offer"
        canSubmit={qtyOk}
        noteOptional
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        <p className="text-sm text-slate-600">
          {line.packLabel} at {formatRupees(line.ratePaise)} — {expiryBandLabel(line.expiryBand)},{' '}
          {deliveryBandLabel(line.deliveryBand)}.
        </p>
        {poolOnly && (
          <p className="text-xs text-slate-500">
            The seller has already answered this offer. Only fewer boxes than its minimum order can
            still join its pool.
          </p>
        )}
        <p className="text-xs text-slate-500">
          It goes to the seller to confirm (Purchase → Confirmations)
          {line.moqBand !== '1'
            ? ', or into the pool if he wants fewer than its minimum order'
            : ''}
          . Delivery is to his delivery location, or his registered address.
        </p>
        <Input
          label="Boxes he wants"
          type="number"
          min={1}
          required
          value={qty}
          onChange={(event) => setQty(event.target.value)}
        />
      </ActionModal>
    </>
  );
}

// 2 Nov — BR-136: a decided line opens its next group once the orders are made, so "closed" only
// means something is still in flight, or the seller said no, or it is sold out.
const CLOSED_LABEL = {
  confirmed: 'Confirmation in progress',
  short: 'Short — boxes to be divided',
  requoted: 'Seller revised — awaiting buyers',
  declined: 'Seller declined — closed',
  sold_out: 'Sold out',
} as const;

/**
 * 2 Nov — what Sales can do with one offer on his board: "He wants it" while it is open; nothing
 * once the seller has answered it (a line has one request group for life, BR-135), said so up
 * front instead of after a refusal; and, when he already holds a place in the offer's pool, that
 * place with Change boxes / Withdraw (free while not binding, BR-154).
 */
export function OfferAction({
  line,
  counterpartyId,
  direction,
  onDone,
  notApproved = false,
}: {
  line: BoardForBuyerLine;
  counterpartyId: string;
  direction?: 'in' | 'out';
  onDone: () => void;
  notApproved?: boolean;
}) {
  const closedBadge = line.closed ? (
    <Badge tone="neutral">{CLOSED_LABEL[line.closed]}</Badge>
  ) : null;
  // His place in the pool comes first: the pool is separate from the seller's decision on the
  // line, so he can still be changed or withdrawn even when the line is closed.
  if (line.inPool) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        {closedBadge}
        <PoolPlace
          place={line.inPool}
          counterpartyId={counterpartyId}
          direction={direction}
          onDone={onDone}
        />
      </div>
    );
  }
  if (line.closed && !line.poolOpen) {
    return (
      <div className="flex items-center gap-2">
        {closedBadge}
        <Button
          size="sm"
          variant="secondary"
          disabled
          title="This offer takes no more requests right now."
        >
          He wants it
        </Button>
      </div>
    );
  }
  if (line.closed) {
    // Closed, but its pool is still open: fewer boxes than the minimum can still join it.
    return (
      <div className="flex items-center gap-2">
        {closedBadge}
        <HeWantsItButton
          line={line}
          counterpartyId={counterpartyId}
          direction={direction}
          onDone={onDone}
          notApproved={notApproved}
          poolOnly
        />
      </div>
    );
  }
  return (
    <HeWantsItButton
      line={line}
      counterpartyId={counterpartyId}
      direction={direction}
      onDone={onDone}
      notApproved={notApproved}
    />
  );
}

function PoolPlace({
  place,
  counterpartyId,
  direction,
  onDone,
}: {
  place: NonNullable<BoardForBuyerLine['inPool']>;
  counterpartyId: string;
  direction?: 'in' | 'out';
  onDone: () => void;
}) {
  const [changing, setChanging] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [qty, setQty] = useState(String(place.boxes));
  const parsedQty = Number(qty);
  const qtyOk = Number.isInteger(parsedQty) && parsedQty >= 1 && parsedQty !== place.boxes;
  const change = useAction(async (token, callNote) => {
    await proxyPoolChange(token, place.poolId, {
      buyerCounterpartyId: counterpartyId,
      qty: parsedQty,
      callNote,
      ...(direction ? { direction } : {}),
    });
    return `Changed to ${parsedQty} ${parsedQty === 1 ? 'box' : 'boxes'} in the pool.`;
  }, onDone);
  const withdraw = useAction(async (token, callNote) => {
    await proxyPoolWithdraw(token, place.poolId, {
      buyerCounterpartyId: counterpartyId,
      callNote,
      ...(direction ? { direction } : {}),
    });
    return 'Withdrawn from the pool.';
  }, onDone);
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <span className="text-xs text-slate-600">
        In the pool with {place.boxes} {place.boxes === 1 ? 'box' : 'boxes'} ({place.committedBoxes}{' '}
        of {place.moq})
      </span>
      {place.canChange ? (
        <>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setQty(String(place.boxes));
              setChanging(true);
            }}
          >
            Change boxes
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setWithdrawing(true)}>
            Withdraw
          </Button>
        </>
      ) : (
        <Badge tone="neutral">Binding — can&apos;t be changed</Badge>
      )}
      <ActionModal
        open={changing}
        title="Change his boxes in the pool"
        submitLabel="Change boxes"
        canSubmit={qtyOk}
        onClose={() => setChanging(false)}
        onSubmit={change}
      >
        <p className="text-sm text-slate-600">
          He is in this offer&apos;s pool with {place.boxes} {place.boxes === 1 ? 'box' : 'boxes'}.
        </p>
        <Input
          label="Boxes he wants"
          type="number"
          min={1}
          required
          value={qty}
          onChange={(event) => setQty(event.target.value)}
        />
      </ActionModal>
      <ActionModal
        open={withdrawing}
        title="Withdraw him from the pool"
        submitLabel="Withdraw"
        danger
        onClose={() => setWithdrawing(false)}
        onSubmit={withdraw}
      >
        <p className="text-sm text-slate-600">
          He leaves this offer&apos;s pool and his {place.boxes}{' '}
          {place.boxes === 1 ? 'box comes' : 'boxes come'} out of it. Free, as it is not binding
          yet.
        </p>
      </ActionModal>
    </div>
  );
}

/** Walks away from / cancels an ask — free, never a strike (BR-130). */
export function CancelAskButton({
  askId,
  counterpartyId,
  label,
  onDone,
}: {
  askId: string;
  counterpartyId: string;
  label: 'Cancel' | 'Walk away';
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const submit = useAction(async (token, callNote) => {
    await proxyDeclineAsk(token, askId, { buyerCounterpartyId: counterpartyId, callNote });
    return 'Ask withdrawn.';
  }, onDone);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        {label}
      </Button>
      <ActionModal
        open={open}
        title={label === 'Walk away' ? 'He walks away' : 'Cancel this ask'}
        submitLabel={label === 'Walk away' ? 'Walk away' : 'Cancel ask'}
        danger
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        <p className="text-sm text-slate-600">
          The ask and any rate held on it close. This is free and counts nothing against him.
        </p>
      </ActionModal>
    </>
  );
}

/**
 * He asked → Rate given: pick the line(s) on his board to give him — one or several. A line a
 * seller has already quoted on this ask is marked, and giving it gives that quote. The ask
 * leaves "He asked" as soon as any rate is given.
 */
export function GiveRateButton({
  ask,
  buyerId,
  onDone,
}: {
  ask: BuyerFileOpenAsk;
  buyerId: string;
  onDone: () => void;
}) {
  const { callApi } = useAuth();
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<BoardForBuyerLine[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const quotedLineIds = new Set(ask.pendingQuotes.map((q) => q.listingLineId));

  useEffect(() => {
    if (!open) return;
    setPickedIds([]);
    setLoadError(null);
    setLines(null);
    callApi((token) => getSalesBoardForBuyer(token, buyerId))
      .then((products: BoardForBuyerProduct[]) => {
        const matching = products
          .filter((p) => (ask.productId ? p.productId === ask.productId : true))
          .flatMap((p) => p.ladder)
          .filter((l) => (ask.skuId ? l.skuId === ask.skuId : true));
        // The offers already quoted on this ask come first.
        const quotedFirst = (l: BoardForBuyerLine) => (quotedLineIds.has(l.listingLineId) ? 0 : 1);
        setLines([...matching].sort((a, b) => quotedFirst(a) - quotedFirst(b)));
      })
      .catch((caught: unknown) => setLoadError(errorText(caught)));
    // `quotedLineIds` is left out of the deps on purpose: it is rebuilt each render.
    // (No react-hooks lint plugin is installed here, so no disable comment.)
  }, [open, callApi, buyerId, ask.productId, ask.skuId]);

  const submit = useAction(async (token, callNote) => {
    // One at a time: a refusal stops the run, and the page refetches to show what did go.
    for (const listingLineId of pickedIds) {
      await giveRateOnAsk(token, ask.askId, { listingLineId, callNote });
    }
    return pickedIds.length === 1
      ? 'Rate given — moved to Rate given.'
      : `${pickedIds.length} rates given.`;
  }, onDone);

  const toggle = (id: string) =>
    setPickedIds((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id],
    );

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Give rate
      </Button>
      <ActionModal
        open={open}
        title="Give him a rate"
        submitLabel={
          pickedIds.length > 1 ? `Give these ${pickedIds.length} rates` : 'Give this rate'
        }
        canSubmit={pickedIds.length > 0}
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        <p className="text-sm text-slate-600">
          {ask.brand}
          {ask.packLabel ? ` · ${ask.packLabel}` : ''} — he asked for {ask.qty}. Tick one or more
          rates from his board; he holds each for 24 hours.
          {ask.expectedRatePaise != null && (
            <>
              {' '}
              <strong>He said he hopes to pay {formatRupees(ask.expectedRatePaise)}.</strong>
            </>
          )}
        </p>
        {loadError && (
          <p role="alert" className="text-sm text-danger-600">
            {loadError}
          </p>
        )}
        {lines === null && !loadError && (
          <p className="text-sm text-slate-500">Loading his board…</p>
        )}
        {lines?.length === 0 && (
          <p className="text-sm text-slate-500">Nothing on his board matches this ask right now.</p>
        )}
        {lines && lines.length > 0 && (
          <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto">
            {lines.map((line) => (
              <li key={line.listingLineId}>
                <label
                  className={`flex cursor-pointer flex-wrap items-center gap-2 rounded-md border p-2 text-sm ${
                    pickedIds.includes(line.listingLineId)
                      ? 'border-brand-500 bg-brand-50'
                      : 'border-slate-200'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={pickedIds.includes(line.listingLineId)}
                    onChange={() => toggle(line.listingLineId)}
                  />
                  <span className="font-semibold text-slate-900">
                    {formatRupees(line.ratePaise)}
                  </span>
                  {line.packLabel && (
                    <span className="text-xs text-slate-500">{line.packLabel}</span>
                  )}
                  {quotedLineIds.has(line.listingLineId) && (
                    <Badge tone="good" variant="chip">
                      Quoted for him
                    </Badge>
                  )}
                  <Badge tone="neutral" variant="chip">
                    {expiryBandLabel(line.expiryBand)}
                  </Badge>
                  <Badge tone="neutral" variant="chip">
                    {moqBandLabel(line.moqBand)}
                  </Badge>
                  <Badge tone="neutral" variant="chip">
                    {deliveryBandLabel(line.deliveryBand)}
                  </Badge>
                  <span className="text-xs text-slate-500">qty {line.qty}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </ActionModal>
    </>
  );
}

/** Rate given → Payment pending: he takes the rate, so the order is raised. */
export function ConfirmRateButton({
  quote,
  counterpartyId,
  onDone,
}: {
  quote: BuyerFileLiveQuote;
  counterpartyId: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  // 4 Nov — an approved Change: the order is raised at its boxes and rate, not the quote's.
  const approved = quote.rateChange?.status === 'approved' ? quote.rateChange : null;
  const boxes = approved ? approved.boxes : Math.min(quote.qtyAvailable, quote.askQty);
  // 2 Nov — a quote for fewer boxes than he asked for leaves the rest of the ask open (BR-127),
  // unless Sales unticks this.
  const short = boxes < quote.askQty;
  const left = quote.askQty - boxes;
  const [keepOpen, setKeepOpen] = useState(true);
  const submit = useAction(async (token, callNote) => {
    const result = await proxyAcceptAskFill(token, quote.askId, {
      buyerCounterpartyId: counterpartyId,
      option: short ? 'partial' : 'full',
      quoteIds: [quote.quoteId],
      callNote,
      ...(short ? { keepRemainderOpen: keepOpen } : {}),
      ...(approved ? { approvalId: approved.requestId } : {}),
    });
    if (result.soIds.length === 0) return 'Confirmed.';
    return result.remainingBoxes > 0 && keepOpen
      ? `Order raised for ${result.filledBoxes} boxes — now in Payment pending. ${result.remainingBoxes} still open under He asked.`
      : 'Order raised — now in Payment pending.';
  }, onDone);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Confirm
      </Button>
      <ActionModal
        open={open}
        title="He confirms the rate"
        submitLabel="Confirm and raise the order"
        noteOptional
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        <p className="text-sm text-slate-600">
          {quote.brand}
          {quote.packLabel ? ` · ${quote.packLabel}` : ''}, {quote.qtyAvailable} available. This
          raises his order and starts his 24-hour payment window.
        </p>
        {approved && (
          <p className="rounded-md border border-brand-200 bg-brand-50 p-2 text-sm text-slate-700">
            Approved by {approved.decidedByName ?? 'his leader'}: the order is raised for{' '}
            <strong>{approved.boxes} boxes</strong> at{' '}
            <strong>{formatRupees(approved.ratePaise)}</strong> (he was shown{' '}
            {formatRupees(approved.shownRatePaise)}).
          </p>
        )}
        {short && (
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 rounded border-slate-300"
              checked={keepOpen}
              onChange={(event) => setKeepOpen(event.target.checked)}
            />
            <span>
              Keep the remaining {left} {left === 1 ? 'box' : 'boxes'} open. He asked for{' '}
              {quote.askQty} and this covers {boxes}; Purchase goes on looking for the rest. Untick
              to close the ask with what is ordered.
            </span>
          </label>
        )}
      </ActionModal>
    </>
  );
}

const reasonLabel = (code: RateChangeReason | null): string | null =>
  RATE_CHANGE_REASONS.find((r) => r.code === code)?.label ?? null;

/**
 * 4 Nov — Rate given → Change. He wants other boxes or another rate than the one he was shown, so
 * Sales asks for it. His Sales Leader (or Admin) approves it, and then Confirm raises the order at
 * the approved figures. The seller's own quote is not touched, and his hold is not extended while it
 * waits. The rate may go up as well as down.
 */
export function ChangeRateButton({
  what,
  shownPaise,
  maxBoxes,
  boxesHint = 'what the seller can send, and what he still wants',
  holdEnded = false,
  send,
  onDone,
}: {
  /** What he was given, for the heading — "ACEMAIN · 1 KG". */
  what: string;
  /** His rate as he was shown it; `null` while the margin matrix has no cell for him. */
  shownPaise: number | null;
  /** The most the order can take — and what it takes if nothing changes. */
  maxBoxes: number;
  boxesHint?: string;
  /** His 24-hour hold is over: nothing can be asked on it any more. */
  holdEnded?: boolean;
  /** The call that sends the request — for a quote, or for a pile deal. */
  send: (
    token: string,
    input: { boxes: number; ratePaise: number; reasonCode?: RateChangeReason; callNote: string },
  ) => Promise<unknown>;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [boxes, setBoxes] = useState(String(maxBoxes));
  const [rupees, setRupees] = useState('');
  const [reason, setReason] = useState<RateChangeReason | ''>('');

  const parsedBoxes = Number(boxes);
  const boxesOk = Number.isInteger(parsedBoxes) && parsedBoxes >= 1 && parsedBoxes <= maxBoxes;
  const ratePaise = Math.round(Number(rupees) * 100);
  const rateOk = rupees.trim() !== '' && Number.isFinite(ratePaise) && ratePaise > 0;
  const rateChanged = rateOk && ratePaise !== shownPaise;
  const changed = parsedBoxes !== maxBoxes || rateChanged;
  const canSubmit = boxesOk && rateOk && changed && (!rateChanged || reason !== '');

  const submit = useAction(async (token, callNote) => {
    await send(token, {
      boxes: parsedBoxes,
      ratePaise,
      ...(rateChanged && reason ? { reasonCode: reason } : {}),
      callNote,
    });
    return 'Sent for approval — you will be told when it is decided.';
  }, onDone);

  return (
    <>
      {holdEnded && <Badge tone="neutral">Hold ended</Badge>}
      <Button
        size="sm"
        variant="secondary"
        disabled={shownPaise === null || holdEnded}
        title={
          holdEnded
            ? 'His 24-hour hold has ended, so this can no longer be changed.'
            : shownPaise === null
              ? 'No margin is set for his tier on this pack yet.'
              : undefined
        }
        onClick={() => {
          setBoxes(String(maxBoxes));
          setRupees(shownPaise !== null ? (shownPaise / 100).toFixed(2) : '');
          setReason('');
          setOpen(true);
        }}
      >
        Change
      </Button>
      <ActionModal
        open={open}
        title="Change the boxes or the rate"
        submitLabel="Ask for approval"
        canSubmit={canSubmit}
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        <p className="text-sm text-slate-600">
          {what} — he was shown {shownPaise !== null ? formatRupees(shownPaise) : '—'} for{' '}
          {maxBoxes} {maxBoxes === 1 ? 'box' : 'boxes'}.
        </p>
        <p className="text-xs text-slate-500">
          His Sales Leader (or Admin) approves this first; then you Confirm. His 24-hour hold is not
          extended while it waits.
        </p>
        <Input
          label="Boxes"
          type="number"
          min={1}
          max={maxBoxes}
          required
          hint={`Up to ${maxBoxes} — ${boxesHint}.`}
          value={boxes}
          onChange={(event) => setBoxes(event.target.value)}
        />
        <Input
          label="Rate (₹)"
          type="number"
          min={0}
          step="0.01"
          required
          value={rupees}
          onChange={(event) => setRupees(event.target.value)}
        />
        {rateChanged && (
          <Select
            label="Why the rate changes"
            required
            value={reason}
            onChange={(event) => setReason(event.target.value as RateChangeReason | '')}
          >
            <option value="">Pick a reason…</option>
            {RATE_CHANGE_REASONS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.label}
              </option>
            ))}
          </Select>
        )}
      </ActionModal>
    </>
  );
}

/** What was asked, who asked and who decided — shown under the product while a change stands. */
export function RateChangeNote({ change }: { change: BuyerFileRateChange }) {
  const tone =
    change.status === 'approved' ? 'good' : change.status === 'rejected' ? 'bad' : 'warn';
  const label =
    change.status === 'approved'
      ? 'Change approved'
      : change.status === 'rejected'
        ? 'Change rejected'
        : 'Waiting for approval';
  const why = reasonLabel(change.reasonCode);
  return (
    <div className="mt-2 flex flex-col gap-1 border-l-2 border-brand-200 pl-2 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={tone}>{label}</Badge>
        <span className="font-semibold text-slate-900">
          {change.boxes} {change.boxes === 1 ? 'box' : 'boxes'} at {formatRupees(change.ratePaise)}
        </span>
        <span className="text-slate-500">(shown {formatRupees(change.shownRatePaise)})</span>
      </div>
      <div className="text-slate-500">
        Asked by {change.requestedByName}
        {why ? ` — ${why}` : ''}
        {change.callNote ? `: “${change.callNote}”` : ''}
      </div>
      {change.decidedByName && (
        <div className="text-slate-500">
          {change.status === 'rejected' ? 'Rejected' : 'Approved'} by {change.decidedByName}
          {change.decisionNote ? `: “${change.decisionNote}”` : ''}
        </div>
      )}
    </div>
  );
}

/** The requester (or Admin) takes a waiting or approved change back — before Confirm has used it. */
export function WithdrawRateChangeButton({
  requestId,
  onDone,
}: {
  requestId: string;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const submit = useAction(async (token) => {
    await withdrawRateChange(token, requestId);
    return 'Request withdrawn.';
  }, onDone);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Withdraw request
      </Button>
      <ActionModal
        open={open}
        title="Take the request back"
        submitLabel="Withdraw request"
        danger
        noteOptional
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        <p className="text-sm text-slate-600">
          The change is dropped. You can Confirm the rate as he was shown it, or ask again.
        </p>
      </ActionModal>
    </>
  );
}

/** His Sales Leader (or Admin) approves or rejects a waiting change; a rejection needs a reason. */
export function DecideRateChangeButtons({
  change,
  onDone,
}: {
  change: BuyerFileRateChange;
  onDone: () => void;
}) {
  const [decision, setDecision] = useState<'approved' | 'rejected' | null>(null);
  const approving = decision === 'approved';
  const submit = useAction(async (token, note) => {
    await decideRateChange(token, change.requestId, { decision: decision ?? 'rejected', note });
    return approving ? 'Approved — Sales can Confirm it now.' : 'Rejected.';
  }, onDone);
  const why = reasonLabel(change.reasonCode);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setDecision('approved')}>
        Approve
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setDecision('rejected')}>
        Reject
      </Button>
      <ActionModal
        open={decision !== null}
        title={approving ? 'Approve the change' : 'Reject the change'}
        submitLabel={approving ? 'Approve' : 'Reject'}
        danger={!approving}
        noteOptional={approving}
        onClose={() => setDecision(null)}
        onSubmit={submit}
      >
        <p className="text-sm text-slate-700">
          {change.requestedByName} asks to confirm <strong>{change.boxes} boxes</strong> at{' '}
          <strong>{formatRupees(change.ratePaise)}</strong>. He was shown{' '}
          {formatRupees(change.shownRatePaise)}.{why ? ` Reason: ${why}.` : ''}
        </p>
        {change.callNote && <p className="text-xs text-slate-500">“{change.callNote}”</p>}
        {!approving && (
          <p className="text-xs text-slate-500">
            Say why in the note — it goes back to the person who asked.
          </p>
        )}
      </ActionModal>
    </>
  );
}

/**
 * The buttons on a held rate or a pile deal while a change may stand in front of it. A change
 * waiting for approval holds Confirm back (its requester can withdraw it, his leader decides it);
 * once approved, Confirm raises the order at the approved figures; otherwise Confirm sits beside
 * Change. Shared by the quote rows and the pile-deal rows.
 */
export function RateChangeActions({
  change,
  confirm,
  changeButton,
  onDone,
}: {
  change: BuyerFileRateChange | null | undefined;
  confirm: ReactNode;
  changeButton: ReactNode;
  onDone: () => void;
}) {
  if (change?.status === 'pending') {
    return (
      <>
        {change.canDecide && <DecideRateChangeButtons change={change} onDone={onDone} />}
        {change.canWithdraw && (
          <WithdrawRateChangeButton requestId={change.requestId} onDone={onDone} />
        )}
      </>
    );
  }
  return (
    <>
      {confirm}
      {change?.status === 'approved'
        ? change.canWithdraw && (
            <WithdrawRateChangeButton requestId={change.requestId} onDone={onDone} />
          )
        : changeButton}
    </>
  );
}

/** Payment pending → Paid: Sales takes the UTR, posts the receipt and releases the PO. */
export function MarkPaidButton({ order, onDone }: { order: SalesOrderRow; onDone: () => void }) {
  const { hasPermission } = useAuth();
  const { paymentMakerChecker } = useSwitches();
  const [open, setOpen] = useState(false);
  const [utr, setUtr] = useState('');
  const submit = useAction(async (token, callNote) => {
    const result = await markOrderPaid(token, order.soId, { utr: utr.trim(), callNote });
    return `Marked paid — ${result.poNo} released.`;
  }, onDone);
  if (!hasPermission(PERMISSIONS.SALES_MARK_PAID)) return null;
  // Gate A (PAYMENT_MAKER_CHECKER): Sales no longer marks an order paid. He enters the payment
  // details in the buyer funnel and a different person in Accounts confirms them.
  if (paymentMakerChecker) {
    return (
      <span className="text-xs text-slate-500">
        Enter the payment details in the buyer funnel — Accounts confirms them.
      </span>
    );
  }
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Mark paid
      </Button>
      <ActionModal
        open={open}
        title={`Mark ${order.soNo} paid`}
        submitLabel="Mark paid"
        canSubmit={utr.trim().length >= 6}
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        <p className="text-sm text-slate-600">
          Records ₹{(order.totalPaise / 100).toFixed(2)} received for this order and releases the
          purchase order. The UTR goes on the bank book, so it must be the real one.
        </p>
        <Input
          label="UTR / bank reference"
          required
          value={utr}
          onChange={(event) => setUtr(event.target.value)}
        />
      </ActionModal>
    </>
  );
}

/** What an order in Paid is still waiting on before it can be billed — it is never faked from here. */
export function paidWaitingOn(state: string): string | null {
  if (state === 'po_released') return 'Waiting on leg 1 dispatch';
  if (state === 'dispatched_leg1' || state === 'at_indore') return 'Waiting on dock inspection';
  return null;
}

/** Paid → Billed: key the Marg invoice. Only offered once the dock has inspected the order. */
export function MarkBilledButton({
  order,
  onDone,
  skipSteps = false,
}: {
  order: SalesOrderRow;
  onDone: () => void;
  /** INTERIM — the order is not inspected yet; Sales records leg 1 and the inspection too. */
  skipSteps?: boolean;
}) {
  const { hasPermission } = useAuth();
  const { paymentMakerChecker, requireDocumentFiles } = useSwitches();
  const [open, setOpen] = useState(false);
  const [legOneRef, setLegOneRef] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [value, setValue] = useState((order.totalPaise / 100).toFixed(2));
  const [ewayNo, setEwayNo] = useState('');
  const [fileId, setFileId] = useState('');
  const fileMissing = useFileMissing(fileId);
  const valuePaise = Math.round(Number(value) * 100);
  const submit = useAction(async (token, callNote) => {
    const fields = {
      margInvoiceNo: invoiceNo.trim(),
      date: new Date(date).toISOString(),
      valuePaise,
      ewayNo: ewayNo.trim(),
      ...(fileId ? { fileId } : {}),
      callNote,
    };
    const result = skipSteps
      ? await skipOrderToBilled(token, order.soId, {
          ...fields,
          ...(legOneRef.trim() ? { legOneRef: legOneRef.trim() } : {}),
        })
      : await markOrderBilled(token, order.soId, fields);
    if (result.state === 'query') {
      throw new ActionRefused(
        'The invoice value is more than ₹5 away from the order total, so it was logged as a query and nothing moved. Re-key it with the correct value.',
      );
    }
    return `${order.soNo} billed — now in Billed.`;
  }, onDone);
  if (
    !hasPermission(skipSteps ? PERMISSIONS.SALES_SKIP_TO_BILLED : PERMISSIONS.SALES_MARK_BILLED)
  ) {
    return null;
  }
  // Gate A: the dock records the goods and Purchase applies the result; Sales cannot skip past them.
  if (skipSteps && (paymentMakerChecker || requireDocumentFiles)) return null;
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        {skipSteps ? 'Move to billed' : 'Mark billed'}
      </Button>
      <ActionModal
        open={open}
        title={`Bill ${order.soNo} in Marg`}
        submitLabel={skipSteps ? 'Skip ahead and bill' : 'Mark billed'}
        canSubmit={
          invoiceNo.trim().length > 0 &&
          ewayNo.trim().length > 0 &&
          Number.isFinite(valuePaise) &&
          valuePaise > 0 &&
          !fileMissing
        }
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        {skipSteps && (
          <div className="rounded-md border border-warning-500/40 bg-warning-50 p-3 text-sm text-warning-600">
            <p className="font-medium">This skips Logistics and the dock.</p>
            <p>
              It records leg 1 and an all-accepted inspection as “recorded by Sales, not physically
              verified”, which also books the seller’s bill. Only use it when the goods really did
              reach Indore in full.
            </p>
          </div>
        )}
        <p className="text-sm text-slate-600">
          Key the invoice exactly as it stands in Marg. The value must be within ₹5 of the order
          total (₹{(order.totalPaise / 100).toFixed(2)}) — there is no override.
        </p>
        {skipSteps && order.state === 'po_released' && (
          <Input
            label="Leg 1 reference (LR or bus number), if you have it"
            value={legOneRef}
            onChange={(event) => setLegOneRef(event.target.value)}
          />
        )}
        <Input
          label="Marg invoice number"
          required
          value={invoiceNo}
          onChange={(event) => setInvoiceNo(event.target.value)}
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Invoice date"
            type="date"
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
          <Input
            label="Invoice value (₹)"
            type="number"
            step="0.01"
            min="0"
            required
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </div>
        <Input
          label="E-way bill number"
          required
          value={ewayNo}
          onChange={(event) => setEwayNo(event.target.value)}
        />
        <DocumentField
          label="Marg bill (photo or PDF)"
          purpose="marg_bill"
          value={fileId}
          onChange={setFileId}
        />
      </ActionModal>
    </>
  );
}

/** Billed → Dispatch: leg 2 leaves Indore — the same record Logistics keeps (BR-176). */
export function DispatchButton({ order, onDone }: { order: SalesOrderRow; onDone: () => void }) {
  const { hasPermission } = useAuth();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'transport' | 'bus'>('transport');
  const [transporter, setTransporter] = useState('');
  const [lr, setLr] = useState('');
  const [busNo, setBusNo] = useState('');
  const [driver, setDriver] = useState('');
  const [driverMobile, setDriverMobile] = useState('');
  const [freightTerms, setFreightTerms] = useState<'prepaid' | 'to_pay'>('to_pay');
  const [freight, setFreight] = useState('0');
  const [photoRef, setPhotoRef] = useState('');
  const photoMissing = useFileMissing(photoRef);
  const freightAmountPaise = Math.round(Number(freight) * 100);
  const detailsOk =
    !photoMissing &&
    (mode === 'transport'
      ? lr.trim().length > 0
      : busNo.trim().length > 0 && driver.trim().length > 0 && driverMobile.trim().length > 0);
  const submit = useAction(async (token, callNote) => {
    await dispatchOrder(token, order.soId, {
      ...(photoRef ? { photoRef } : {}),
      mode,
      ...(mode === 'transport'
        ? { ...(transporter.trim() ? { transporter: transporter.trim() } : {}), lr: lr.trim() }
        : { busNo: busNo.trim(), driver: driver.trim(), driverMobile: driverMobile.trim() }),
      freightTerms,
      freightAmountPaise,
      callNote,
    });
    return `${order.soNo} dispatched — now in Dispatch.`;
  }, onDone);
  if (!hasPermission(PERMISSIONS.SALES_DISPATCH)) return null;
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Dispatch
      </Button>
      <ActionModal
        open={open}
        title={`Dispatch ${order.soNo} from Indore`}
        submitLabel="Dispatch"
        canSubmit={detailsOk && Number.isFinite(freightAmountPaise) && freightAmountPaise >= 0}
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        <p className="text-sm text-slate-600">
          This starts his 7-day window to confirm or complain, and tells him it has left.
        </p>
        <Select
          label="How it goes"
          value={mode}
          onChange={(event) => setMode(event.target.value as 'transport' | 'bus')}
        >
          <option value="transport">Transport (LR)</option>
          <option value="bus">Bus</option>
        </Select>
        {mode === 'transport' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              label="LR number"
              required
              value={lr}
              onChange={(event) => setLr(event.target.value)}
            />
            <Input
              label="Transporter"
              value={transporter}
              onChange={(event) => setTransporter(event.target.value)}
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Input
              label="Bus number"
              required
              value={busNo}
              onChange={(event) => setBusNo(event.target.value)}
            />
            <Input
              label="Driver"
              required
              value={driver}
              onChange={(event) => setDriver(event.target.value)}
            />
            <Input
              label="Driver mobile"
              required
              value={driverMobile}
              onChange={(event) => setDriverMobile(event.target.value)}
            />
          </div>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Freight"
            value={freightTerms}
            onChange={(event) => setFreightTerms(event.target.value as 'prepaid' | 'to_pay')}
          >
            <option value="to_pay">To pay</option>
            <option value="prepaid">Prepaid</option>
          </Select>
          <Input
            label="Freight amount (₹)"
            type="number"
            step="0.01"
            min="0"
            value={freight}
            onChange={(event) => setFreight(event.target.value)}
          />
        </div>
        <DocumentField
          label="Photo of the LR slip or bus ticket"
          purpose="dispatch_photo"
          value={photoRef}
          onChange={setPhotoRef}
        />
      </ActionModal>
    </>
  );
}

/** Dispatch → Delivered: the buyer's confirmation of receipt, taken on a call. */
export function MarkDeliveredButton({
  order,
  onDone,
}: {
  order: SalesOrderRow;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const submit = useAction(async (token, callNote) => {
    await markOrderDelivered(token, order.soId, { callNote });
    return `${order.soNo} delivered.`;
  }, onDone);
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        Mark delivered
      </Button>
      <ActionModal
        open={open}
        title={`${order.soNo} reached him`}
        submitLabel="Mark delivered"
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        <p className="text-sm text-slate-600">
          This is his own “I have it”, recorded for him. It closes the order and ends his 7-day
          window to complain — only do it once he has said so, and put that in the note.
        </p>
      </ActionModal>
    </>
  );
}

/** Payment pending → cancelled, before any money is posted. */
export function CancelOrderButton({ order, onDone }: { order: SalesOrderRow; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  // Gate A: the reason is one of a list, and a payment he already sent is flagged for Accounts.
  const { paymentMakerChecker } = useSwitches();
  const { options } = useFormOptions(paymentMakerChecker);
  const [reasonCode, setReasonCode] = useState('');
  const submit = useAction(async (token, callNote) => {
    if (paymentMakerChecker && !reasonCode) {
      throw new ActionRefused('Choose why he dropped out.');
    }
    await cancelUnpaidOrder(token, order.soId, {
      callNote,
      ...(paymentMakerChecker ? { reasonCode } : {}),
    });
    return `${order.soNo} cancelled.`;
  }, onDone);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Cancel order
      </Button>
      <ActionModal
        open={open}
        title={`Cancel ${order.soNo}`}
        submitLabel="Cancel order"
        danger
        onClose={() => setOpen(false)}
        onSubmit={submit}
      >
        {paymentMakerChecker ? (
          <>
            <p className="text-sm text-slate-600">
              Only possible while no money is posted. A payment he has already sent is flagged for
              Accounts to check for a refund.
            </p>
            <Select
              label="Why he dropped out"
              required
              value={reasonCode}
              onChange={(event) => setReasonCode(event.target.value)}
            >
              <option value="">Choose…</option>
              {orderedLeakReasons(options?.b6LeakReasons ?? []).map((r) => (
                <option key={r.code} value={r.code}>
                  {r.label}
                </option>
              ))}
            </Select>
          </>
        ) : (
          <p className="text-sm text-slate-600">
            Only possible while no money is posted or claimed against it. Nothing is counted against
            him.
          </p>
        )}
      </ActionModal>
    </>
  );
}
