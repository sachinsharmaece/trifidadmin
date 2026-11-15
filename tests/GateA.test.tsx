import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '../src/auth/AuthContext';
import {
  callFunnelAction,
  getFunnelFormOptions,
  getServerSwitches,
  type FunnelFormOptions,
  type FunnelRowAction,
} from '../src/api/funnel';
import { ToastProvider } from '../src/components/ui/Toast';
import { ActionPanel } from '../src/desks/funnel/ActionPanel';
import { handlingFor, type InlineForm } from '../src/desks/funnel/actionForms';
import { modelFromAccounts, type PopupModel } from '../src/desks/funnel/popupModel';
import type { AccountsQueueRow } from '../src/api/funnel';
import {
  CancelOrderButton,
  MarkBilledButton,
  MarkPaidButton,
} from '../src/desks/sales/BuyerStageActions';
import type { SalesOrderRow } from '../src/api/sales';
import { cancelUnpaidOrder } from '../src/api/sales';
import { resetSwitchesCache } from '../src/lib/useSwitches';

/** Funnel Phase 5 — Gate A (payment maker-checker) on the screens. The server enforces; these check what is drawn and sent. */

vi.mock('../src/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../src/api/funnel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/funnel')>()),
  callFunnelAction: vi.fn(),
  getFunnelFormOptions: vi.fn(),
  getServerSwitches: vi.fn(),
}));
vi.mock('../src/api/sales', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/sales')>()),
  cancelUnpaidOrder: vi.fn(),
}));

const NO_SWITCHES = { paymentMakerChecker: false, fileStorage: false, requireDocumentFiles: false };

const OPTIONS: FunnelFormOptions = {
  paymentMakerChecker: true,
  banks: [],
  b6LeakReasons: [
    { code: 'cheaper_elsewhere', label: 'Found it cheaper elsewhere', list: 'after_yes' },
    { code: 'old_standard', label: 'Not interested any more', list: 'standard' },
    { code: 'changed_mind', label: 'Changed his mind', list: 'after_yes' },
  ],
};

const action = (
  over: Partial<FunnelRowAction> & Pick<FunnelRowAction, 'key' | 'label'>,
): FunnelRowAction => ({
  owner: { desk: 'sales', label: 'Sales' },
  state: 'live',
  reason: null,
  call: { method: 'POST', path: '/staff/sales/orders/s1/payment-details' },
  moves: null,
  ...over,
});

const MODEL_BASE: Omit<PopupModel, 'actions'> = {
  title: 'Sharma Traders',
  subtitle: null,
  items: [],
  tags: [],
  due: null,
  detail: null,
  ctx: {
    kind: 'so',
    ids: { soId: 's1' },
    party: { id: 'b-1', counterpartyId: 'cp-1', firm: 'Sharma Traders' },
    boxes: { wanted: 10, supplied: 10, available: null, text: null },
    quantity: { moqBoxes: 5, baseUnitsPerBox: 20, lotBaseUnits: 200 },
  },
};

function setUp(): void {
  vi.mocked(useAuth).mockReturnValue({
    login: vi.fn(),
    verifyMfa: vi.fn(),
    logout: vi.fn(),
    hasPermission: () => true,
    status: 'authenticated',
    me: null,
    callApi: ((fn: (token: string) => unknown) => fn('token')) as never,
    sessionExpiredNotice: false,
    dismissSessionExpiredNotice: vi.fn(),
  });
}

beforeEach(() => {
  setUp();
  resetSwitchesCache();
  vi.mocked(callFunnelAction).mockReset().mockResolvedValue({});
  vi.mocked(getFunnelFormOptions).mockReset().mockResolvedValue(OPTIONS);
  vi.mocked(getServerSwitches)
    .mockReset()
    .mockResolvedValue({ ...NO_SWITCHES });
  vi.mocked(cancelUnpaidOrder).mockReset().mockResolvedValue({ cancelled: true });
});

const asForm = (h: ReturnType<typeof handlingFor>): InlineForm => {
  expect(h?.type).toBe('form');
  return h as InlineForm;
};

describe('which form a step gets', () => {
  it('payment details: the Gate A route gets the bank/UTR/amount form; the old route keeps "point this claim here"', () => {
    const gate = asForm(
      handlingFor(action({ key: 'payment_details', label: 'x' }), { kind: 'so' }),
    );
    expect(gate.fields.map((f) => f.name)).toEqual(['utr', 'amount', 'callNote']);
    const old = asForm(
      handlingFor(
        action({
          key: 'payment_details',
          label: 'x',
          call: { method: 'POST', path: '/staff/upcoming-receipts/u1/allocate' },
        }),
        { kind: 'so' },
      ),
    );
    expect(old.fields).toEqual([]);
    expect(old.submitLabel).toBe('Point this payment at this order');
  });

  it('asks for the bank only when Accounts has a list, and sends it', () => {
    const none = asForm(
      handlingFor(action({ key: 'payment_details', label: 'x' }), { kind: 'so' }, OPTIONS),
    );
    expect(none.fields.some((f) => f.name === 'bankAccountId')).toBe(false);

    const withBanks: FunnelFormOptions = {
      ...OPTIONS,
      banks: [{ id: 'bank-1', label: 'HDFC main', bankName: 'HDFC Bank', accountLast4: '4321' }],
    };
    const form = asForm(
      handlingFor(action({ key: 'payment_details', label: 'x' }), { kind: 'so' }, withBanks),
    );
    const bank = form.fields.find((f) => f.name === 'bankAccountId');
    expect(bank?.kind).toBe('select');
    expect(bank?.required).toBe(true);
    expect(bank?.options).toEqual([{ value: 'bank-1', label: 'HDFC main (HDFC Bank ••4321)' }]);
    expect(
      form.build(
        { bankAccountId: 'bank-1', utr: ' UTR123456 ', amount: '1234.50', callNote: ' rang him ' },
        MODEL_BASE.ctx,
      ),
    ).toEqual({
      utr: 'UTR123456',
      amountPaise: 123450,
      bankAccountId: 'bank-1',
      callNote: 'rang him',
    });
  });

  it('leaves the amount out when empty — the server then uses the order balance', () => {
    const form = asForm(
      handlingFor(action({ key: 'payment_details', label: 'x' }), { kind: 'so' }, OPTIONS),
    );
    expect(form.build({ utr: 'UTR123456', amount: '', callNote: 'n' }, MODEL_BASE.ctx)).toEqual({
      utr: 'UTR123456',
      callNote: 'n',
    });
  });

  it("Accounts' confirm sends the UTR and his account, and says it releases the PO", () => {
    const form = asForm(
      handlingFor(
        action({
          key: 'accounts_confirm',
          label: 'x',
          call: { method: 'POST', path: '/staff/accounts/orders/s1/confirm-payment' },
        }),
        { kind: 'so' },
      ),
    );
    expect(form.submitLabel).toBe('Confirm and release the PO');
    expect(
      form.build(
        { utr: 'UTR123456', remitterAccountNumber: '123456789', remitterIfsc: 'hdfc0001234' },
        MODEL_BASE.ctx,
      ),
    ).toEqual({
      utr: 'UTR123456',
      remitterAccountNumber: '123456789',
      remitterIfsc: 'HDFC0001234',
    });
  });

  it('the drop-out form is note-only until Gate A is on, then asks for a reason, "after yes" six first', () => {
    const off = asForm(
      handlingFor(
        action({ key: 'b6_leak', label: 'x' }),
        { kind: 'so' },
        {
          ...OPTIONS,
          paymentMakerChecker: false,
        },
      ),
    );
    expect(off.fields.map((f) => f.name)).toEqual(['callNote']);

    const on = asForm(handlingFor(action({ key: 'b6_leak', label: 'x' }), { kind: 'so' }, OPTIONS));
    const reason = on.fields.find((f) => f.name === 'reasonCode');
    expect(reason?.required).toBe(true);
    expect(reason?.options?.map((o) => o.value)).toEqual([
      'cheaper_elsewhere',
      'changed_mind',
      'old_standard',
    ]);
    expect(on.build({ reasonCode: 'changed_mind', callNote: 'n' }, MODEL_BASE.ctx)).toEqual({
      reasonCode: 'changed_mind',
      callNote: 'n',
    });
  });
});

describe('the popup', () => {
  function renderPanel(actions: FunnelRowAction[]) {
    return render(
      <MemoryRouter>
        <ActionPanel model={{ ...MODEL_BASE, actions }} onActed={vi.fn(async () => undefined)} />
      </MemoryRouter>,
    );
  }

  it('Sales enters the payment details and the SERVER route is called with them', async () => {
    const user = userEvent.setup();
    renderPanel([action({ key: 'payment_details', label: 'Payment details' })]);
    const open = screen.getByRole('button', { name: 'Payment details' });
    await waitFor(() => expect(open).toBeEnabled());
    await user.click(open);
    await user.type(screen.getByLabelText(/UTR he gave you/), 'UTR123456');
    await user.type(screen.getByLabelText(/Call note/), 'He rang at 4');
    await user.click(screen.getByRole('button', { name: 'Send for Accounts to confirm' }));
    await waitFor(() => expect(callFunnelAction).toHaveBeenCalledTimes(1));
    expect(callFunnelAction).toHaveBeenCalledWith(
      'token',
      { method: 'POST', path: '/staff/sales/orders/s1/payment-details' },
      { utr: 'UTR123456', callNote: 'He rang at 4' },
    );
  });

  it('will not send the drop-out without a reason, then sends the code', async () => {
    const user = userEvent.setup();
    renderPanel([
      action({
        key: 'b6_leak',
        label: 'He dropped out',
        call: { method: 'POST', path: '/staff/sales/orders/s1/cancel' },
      }),
    ]);
    const open = screen.getByRole('button', { name: 'He dropped out' });
    await waitFor(() => expect(open).toBeEnabled());
    await user.click(open);
    await user.type(screen.getByLabelText(/Call note/), 'Said no');
    await user.click(screen.getAllByRole('button', { name: 'He dropped out' })[1]!);
    expect(await screen.findByRole('alert')).toHaveTextContent(/Why he dropped out/);
    expect(callFunnelAction).not.toHaveBeenCalled();

    await user.selectOptions(screen.getByLabelText(/Why he dropped out/), 'changed_mind');
    await user.click(screen.getAllByRole('button', { name: 'He dropped out' })[1]!);
    await waitFor(() => expect(callFunnelAction).toHaveBeenCalledTimes(1));
    expect(callFunnelAction).toHaveBeenCalledWith(
      'token',
      { method: 'POST', path: '/staff/sales/orders/s1/cancel' },
      { reasonCode: 'changed_mind', callNote: 'Said no' },
    );
  });

  it('reads the options only when a step that uses them is on the row', () => {
    renderPanel([action({ key: 'sent_to_buyer', label: 'Rate given' })]);
    expect(getFunnelFormOptions).not.toHaveBeenCalled();
  });
});

const ACCOUNTS_CLAIM_ROW = {
  rowId: 'claim:u1:x',
  stage: 'x',
  kind: 'claim',
  step: { key: 'check_refund', label: 'Check a payment for a refund' },
  buyer: { id: 'b-1', counterpartyId: 'cp-1', firm: 'Sharma Traders' },
  seller: null,
  product: { productId: null, brand: '—', technical: '—', packLabel: null },
  boxes: { wanted: null, supplied: null, available: null, text: null },
  expiry: { exact: null, band: null, text: '—' },
  quantity: { moqBoxes: null, baseUnitsPerBox: null, lotBaseUnits: null },
  money: { buyerRate: null, sellerNetRate: null, orderTotalPaise: 500000 },
  due: null,
  late: false,
  tags: ['refund_check'],
  detail: 'Payment details were entered for an order that dropped out.',
  ids: { upcomingReceiptId: 'u1' },
  actions: [],
} satisfies AccountsQueueRow;

describe('Accounts queue', () => {
  it('calls a refund-check claim "Amount sent", not "Order total"', () => {
    const model = modelFromAccounts(ACCOUNTS_CLAIM_ROW);
    expect(model.items.map((i) => i.label)).toContain('Amount sent');
    expect(model.items.map((i) => i.label)).not.toContain('Order total');
    expect(model.items.find((i) => i.label === 'Amount sent')?.value).toBe('₹5,000.00');
  });

  it('keeps "Order total" for an order', () => {
    const model = modelFromAccounts({ ...ACCOUNTS_CLAIM_ROW, kind: 'so' });
    expect(model.items.map((i) => i.label)).toContain('Order total');
  });
});

const ORDER: SalesOrderRow = {
  soId: 's1',
  soNo: 'SO-0001',
  state: 'payment_pending',
  totalPaise: 500000,
  updatedAt: '2026-11-14T10:00:00.000Z',
} as unknown as SalesOrderRow;

function renderButtons(node: React.ReactNode) {
  return render(
    <MemoryRouter>
      <ToastProvider>{node}</ToastProvider>
    </MemoryRouter>,
  );
}

describe('the old Sales buttons', () => {
  it('Mark paid and Move to billed show while the switch is off', async () => {
    renderButtons(
      <>
        <MarkPaidButton order={ORDER} onDone={vi.fn()} />
        <MarkBilledButton order={ORDER} onDone={vi.fn()} skipSteps />
      </>,
    );
    await waitFor(() => expect(getServerSwitches).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Mark paid' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move to billed' })).toBeInTheDocument();
  });

  it('are gone while Gate A is on — and say where payment goes instead', async () => {
    vi.mocked(getServerSwitches).mockResolvedValue({ ...NO_SWITCHES, paymentMakerChecker: true });
    renderButtons(
      <>
        <MarkPaidButton order={ORDER} onDone={vi.fn()} />
        <MarkBilledButton order={ORDER} onDone={vi.fn()} skipSteps />
        <MarkBilledButton order={{ ...ORDER, state: 'inspected' }} onDone={vi.fn()} />
      </>,
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark paid' })).toBeNull());
    expect(screen.queryByRole('button', { name: 'Move to billed' })).toBeNull();
    expect(screen.getByText(/Enter the payment details in the buyer funnel/)).toBeInTheDocument();
    // The ordinary Mark billed (after the dock has inspected) is not part of Gate A.
    expect(screen.getByRole('button', { name: 'Mark billed' })).toBeInTheDocument();
  });

  it('stay (the server decides) when the switch read fails', async () => {
    vi.mocked(getServerSwitches).mockRejectedValue(new Error('offline'));
    renderButtons(<MarkPaidButton order={ORDER} onDone={vi.fn()} />);
    await waitFor(() => expect(getServerSwitches).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Mark paid' })).toBeInTheDocument();
  });

  it('Cancel order asks for a reason while Gate A is on, and sends its code', async () => {
    vi.mocked(getServerSwitches).mockResolvedValue({ ...NO_SWITCHES, paymentMakerChecker: true });
    const user = userEvent.setup();
    renderButtons(<CancelOrderButton order={ORDER} onDone={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Cancel order' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(within(dialog).getByLabelText(/Why he dropped out/)).toBeInTheDocument(),
    );
    await waitFor(() =>
      expect(
        within(dialog).getByRole('option', { name: 'Found it cheaper elsewhere' }),
      ).toBeInTheDocument(),
    );
    await user.selectOptions(within(dialog).getByLabelText(/Why he dropped out/), 'changed_mind');
    await user.type(within(dialog).getByLabelText(/Call note/), 'He said no');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    await waitFor(() => expect(cancelUnpaidOrder).toHaveBeenCalledTimes(1));
    expect(cancelUnpaidOrder).toHaveBeenCalledWith('token', 's1', {
      callNote: 'He said no',
      reasonCode: 'changed_mind',
    });
  });

  it('Cancel order sends no reason while the switch is off — as before', async () => {
    const user = userEvent.setup();
    renderButtons(<CancelOrderButton order={ORDER} onDone={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Cancel order' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByLabelText(/Why he dropped out/)).toBeNull();
    await user.type(within(dialog).getByLabelText(/Call note/), 'He said no');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel order' }));
    await waitFor(() => expect(cancelUnpaidOrder).toHaveBeenCalledTimes(1));
    expect(cancelUnpaidOrder).toHaveBeenCalledWith('token', 's1', { callNote: 'He said no' });
  });
});
