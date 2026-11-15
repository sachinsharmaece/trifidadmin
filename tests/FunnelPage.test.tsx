import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '../src/auth/AuthContext';
import {
  callFunnelAction,
  getFunnelCounts,
  getFunnelRows,
  searchFunnelParties,
  type FunnelCounts,
  type FunnelRow,
  type FunnelRowAction,
  type FunnelRows,
} from '../src/api/funnel';
import { FunnelPage } from '../src/desks/funnel/FunnelPage';

vi.mock('../src/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../src/api/funnel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/funnel')>()),
  getFunnelCounts: vi.fn(),
  getFunnelRows: vi.fn(),
  searchFunnelParties: vi.fn(),
  callFunnelAction: vi.fn(),
}));

const stage = (
  key: string,
  label: string,
  count: number | null,
  extra: Partial<FunnelCounts['stages'][number]> = {},
): FunnelCounts['stages'][number] => ({
  key,
  label,
  meaning: '',
  tracked: true,
  note: null,
  needsParty: false,
  windowed: false,
  count,
  late: 0,
  ...extra,
});

const buyerCounts = (
  over: Partial<Record<string, number>> = {},
  partyId: string | null = null,
): FunnelCounts => ({
  funnel: 'buyers',
  partyId,
  party: partyId ? { id: partyId, firm: 'Sharma Traders' } : null,
  asOf: '2026-11-14T10:00:00.000Z',
  stages: [
    stage('b0', 'On the board', partyId ? 2 : null, { needsParty: true }),
    stage('b1', 'Viewing', null, { tracked: false, note: 'Not recorded.' }),
    stage('b3', 'Pending seller', over.b3 ?? 3, { late: 1 }),
    stage('b4', 'Send confirmation', over.b4 ?? 1),
    stage('b5', "Buyer's call", over.b5 ?? 2),
    stage('b6', 'Order confirmed', over.b6 ?? 2, { late: 1 }),
  ],
});

const action = (
  over: Partial<FunnelRowAction> & Pick<FunnelRowAction, 'key' | 'label'>,
): FunnelRowAction => ({
  owner: { desk: 'sales', label: 'Sales' },
  state: 'live',
  reason: null,
  call: { method: 'POST', path: `/staff/sales/quotes/q1/give` },
  moves: null,
  ...over,
});

const row = (id: string, over: Partial<FunnelRow> = {}): FunnelRow => ({
  rowId: id,
  stage: 'b4',
  kind: 'ask',
  party: { id: 'b-1', counterpartyId: 'cp-1', firm: 'Sharma Traders' },
  product: {
    productId: 'p1',
    brand: 'ThiaMax',
    technical: 'Thiamethoxam 25% WG',
    packLabel: '1 LTR',
  },
  boxes: { wanted: 10, supplied: 6, available: null, text: 'Wanted 10, supplying 6' },
  expiry: { exact: null, band: 'over12', text: 'More than 12 months' },
  quantity: { moqBoxes: 5, baseUnitsPerBox: 20, lotBaseUnits: 120 },
  money: { label: 'Our offer rate', ratePaise: 42000, perBoxPaise: 840000, lotValuePaise: 5040000 },
  due: null,
  late: false,
  tags: [],
  detail: null,
  ids: { askId: 'a1', quoteId: 'q1' },
  actions: [
    action({
      key: 'sent_to_buyer',
      label: 'Rate sent to buyer',
      moves: { buyerStage: 'b5' },
    }),
    action({
      key: 'accounts_confirm',
      label: 'Receipt confirmed',
      state: 'disabled',
      reason: 'Waits for Accounts: receipt confirmed.',
      owner: { desk: 'accounts', label: 'Accounts' },
      call: null,
    }),
    action({
      key: 'reopen',
      label: 'Reopen',
      state: 'unavailable',
      reason: 'Not built yet — raise a new request for the buyer instead.',
      call: null,
    }),
  ],
  ...over,
});

const rowsOf = (stageKey: string, label: string, rows: FunnelRow[]): FunnelRows => ({
  stage: { key: stageKey, label, tracked: true, note: null },
  partyId: null,
  page: 1,
  pageSize: 25,
  count: rows.length,
  late: rows.filter((r) => r.late).length,
  rows,
});

function renderPage(props: Partial<React.ComponentProps<typeof FunnelPage>> = {}) {
  return render(
    <MemoryRouter>
      <FunnelPage side="buyers" basePath="/sales/funnels" {...props} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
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
  vi.mocked(getFunnelCounts).mockReset().mockResolvedValue(buyerCounts());
  vi.mocked(getFunnelRows)
    .mockReset()
    .mockImplementation(async (_t, _s, stageKey) =>
      stageKey === 'b6'
        ? rowsOf('b6', 'Order confirmed', [
            row('so:1', { stage: 'b6', late: true, kind: 'so', ids: { soId: 's1' } }),
            row('so:2', {
              stage: 'b6',
              kind: 'so',
              party: { id: 'b-2', counterpartyId: 'cp-2', firm: 'Dhar Kisan Bhandar' },
              ids: { soId: 's2' },
            }),
          ])
        : rowsOf(stageKey, 'Send confirmation', [row('ask:1')]),
    );
  vi.mocked(searchFunnelParties).mockReset().mockResolvedValue([]);
  vi.mocked(callFunnelAction).mockReset().mockResolvedValue({});
});

describe('the cards', () => {
  it('show each stage\'s count and "n late" in red', async () => {
    renderPage();
    const b6 = await screen.findByRole('button', { name: /Order confirmed/ });
    expect(within(b6).getByText('2')).toBeInTheDocument();
    const late = within(b6).getByText('1 late');
    expect(late.className).toMatch(/text-danger-600/);
    // A stage with nothing late shows no "late" at all.
    expect(
      within(screen.getByRole('button', { name: /Send confirmation/ })).queryByText(/late/),
    ).toBeNull();
  });

  it('say "Not tracked" for a stage the records cannot tell apart, never a made-up 0', async () => {
    renderPage();
    const b1 = await screen.findByRole('button', { name: /Viewing/ });
    expect(within(b1).getByText('Not tracked')).toBeInTheDocument();
    expect(b1).toBeDisabled();
  });

  it('b0 needs one buyer: "Pick a buyer first" until one is chosen', async () => {
    renderPage();
    const b0 = await screen.findByRole('button', { name: /On the board/ });
    expect(within(b0).getByText('Pick a buyer first')).toBeInTheDocument();
    expect(b0).toBeDisabled();
  });

  it('with a buyer picked, b0 has a count and his name is on the page', async () => {
    vi.mocked(getFunnelCounts).mockResolvedValue(buyerCounts({}, 'b-1'));
    renderPage({ partyId: 'b-1' });
    const b0 = await screen.findByRole('button', { name: /On the board/ });
    expect(b0).toBeEnabled();
    expect(within(b0).getByText('2')).toBeInTheDocument();
    expect(await screen.findByText(/Sharma Traders/)).toBeInTheDocument();
    expect(getFunnelCounts).toHaveBeenCalledWith('token', 'buyers', 'b-1');
  });
});

describe('the in-flow popup', () => {
  it('opens directly under the row, with no overlay, and only one at a time', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /Order confirmed/ }));
    const first = await screen.findByRole('button', { name: /Sharma Traders/ });
    const second = screen.getByRole('button', { name: /Dhar Kisan Bhandar/ });

    await user.click(first);
    const popup = screen.getByRole('region', { name: /Details of Sharma Traders/ });
    // In the flow: inside the same list item as its row, not a dialog over the page.
    expect(first.closest('li')).toContainElement(popup);
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(second);
    expect(screen.getAllByRole('region', { name: /Details of/ })).toHaveLength(1);
    expect(
      screen.getByRole('region', { name: /Details of Dhar Kisan Bhandar/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Details of Sharma Traders/ })).toBeNull();
  });

  it('carries the shared header, with the rate labelled for the desk', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /Send confirmation/ }));
    await user.click(await screen.findByRole('button', { name: /Sharma Traders/ }));
    const popup = screen.getByRole('region', { name: /Details of/ });
    for (const label of [
      'Buyer',
      'Product',
      'Pack',
      'Expiry',
      'MOQ',
      'Boxes',
      'Base units',
      'Our offer rate',
      'Per-box rate',
      'Lot value',
    ]) {
      expect(within(popup).getByText(label)).toBeInTheDocument();
    }
    expect(within(popup).getByText('Wanted 10, supplying 6')).toBeInTheDocument();
    expect(within(popup).getByText('More than 12 months')).toBeInTheDocument();
    expect(within(popup).getByText('₹420.00')).toBeInTheDocument();
    expect(within(popup).queryByText('Seller net rate')).toBeNull();
  });

  it('on the Purchase side the same header says "Seller net rate"', async () => {
    const user = userEvent.setup();
    vi.mocked(getFunnelCounts).mockResolvedValue({
      ...buyerCounts(),
      funnel: 'sellers',
      stages: [stage('s2', 'Hold', 1)],
    });
    vi.mocked(getFunnelRows).mockResolvedValue(
      rowsOf('s2', 'Hold', [
        row('so:9', {
          stage: 's2',
          party: { id: 's-1', counterpartyId: 'cp-s', firm: 'Pooja Distributors' },
          money: {
            label: 'Seller net rate',
            ratePaise: 40000,
            perBoxPaise: 800000,
            lotValuePaise: 8000000,
          },
          actions: [],
        }),
      ]),
    );
    renderPage({ side: 'sellers', basePath: '/purchase/funnels' });
    await user.click(await screen.findByRole('button', { name: /Hold/ }));
    await user.click(await screen.findByRole('button', { name: /Pooja Distributors/ }));
    const popup = screen.getByRole('region', { name: /Details of/ });
    expect(within(popup).getByText('Seller net rate')).toBeInTheDocument();
    expect(within(popup).queryByText('Our offer rate')).toBeNull();
  });

  it('shows a row with no rate figure as a dash, not a made-up number', async () => {
    const user = userEvent.setup();
    vi.mocked(getFunnelRows).mockResolvedValue(
      rowsOf('b3', 'Pending seller', [row('ask:3', { stage: 'b3', money: null, actions: [] })]),
    );
    renderPage();
    await user.click(await screen.findByRole('button', { name: /Pending seller/ }));
    await user.click(await screen.findByRole('button', { name: /Sharma Traders/ }));
    const popup = screen.getByRole('region', { name: /Details of/ });
    expect(within(popup).queryByText(/₹/)).toBeNull();
  });
});

describe('the actions', () => {
  async function openB4() {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /Send confirmation/ }));
    await user.click(await screen.findByRole('button', { name: /Sharma Traders/ }));
    return { user, popup: screen.getByRole('region', { name: /Details of/ }) };
  }

  it('shows live as a button, waiting on another desk as a reason, and no endpoint as a reason', async () => {
    const { popup } = await openB4();
    expect(within(popup).getByRole('button', { name: 'Rate sent to buyer' })).toBeEnabled();
    expect(within(popup).getByText('Waits for Accounts: receipt confirmed.')).toBeInTheDocument();
    expect(within(popup).getByText(/Not built yet/)).toBeInTheDocument();
    // The waiting and unavailable ones are not buttons.
    expect(within(popup).queryByRole('button', { name: 'Receipt confirmed' })).toBeNull();
    expect(within(popup).queryByRole('button', { name: 'Reopen' })).toBeNull();
  });

  it("presses the server's own endpoint with the note, then closes the popup, opens the stage it went to, and says what moved", async () => {
    const { user } = await openB4();
    vi.mocked(getFunnelCounts).mockResolvedValue(buyerCounts({ b4: 0, b5: 3 }));
    await user.click(screen.getByRole('button', { name: 'Rate sent to buyer' }));
    await user.type(screen.getByLabelText(/Call note/), 'Gave him the rate');
    await user.click(screen.getByRole('button', { name: 'Rate given to him' }));

    await waitFor(() => expect(callFunnelAction).toHaveBeenCalledTimes(1));
    expect(callFunnelAction).toHaveBeenCalledWith(
      'token',
      { method: 'POST', path: '/staff/sales/quotes/q1/give' },
      { callNote: 'Gave him the rate' },
    );
    // The popup closed, the card it moved to is open, the counts are fresh, one status line.
    await waitFor(() => expect(screen.queryByRole('region', { name: /Details of/ })).toBeNull());
    await waitFor(() =>
      expect(getFunnelRows).toHaveBeenLastCalledWith('token', 'buyers', 'b5', expect.anything()),
    );
    expect(getFunnelCounts).toHaveBeenCalledTimes(2);
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Rate sent to buyer — done.');
    expect(status).toHaveTextContent("Send confirmation → Buyer's call");
    expect(
      within(screen.getByRole('button', { name: /Buyer's call/ })).getByText('3'),
    ).toBeInTheDocument();
  });

  it("names the other side from the server's action map", async () => {
    const user = userEvent.setup();
    vi.mocked(getFunnelRows).mockResolvedValue(
      rowsOf('b5', "Buyer's call", [
        row('pr:1', {
          stage: 'b5',
          kind: 'pile_request',
          ids: { pileRequestId: 'r1' },
          actions: [
            action({
              key: 'buyer_yes',
              label: 'Buyer says yes',
              call: { method: 'POST', path: '/staff/proxy/buyer/pile-offers/r1/accept' },
              moves: { buyerStage: 'b6', sellerStage: 's2' },
            }),
          ],
        }),
      ]),
    );
    vi.mocked(getFunnelCounts)
      .mockResolvedValueOnce(buyerCounts())
      .mockResolvedValue(buyerCounts({ b5: 1, b6: 3 }));
    renderPage();
    await user.click(await screen.findByRole('button', { name: /Buyer's call/ }));
    await user.click(await screen.findByRole('button', { name: /Sharma Traders/ }));
    await user.click(screen.getByRole('button', { name: 'Buyer says yes' }));
    await user.type(screen.getByLabelText(/Call note/), 'He agreed');
    await user.click(screen.getByRole('button', { name: 'He says yes' }));

    await waitFor(() => expect(callFunnelAction).toHaveBeenCalled());
    // The pile deal's accept names the buyer by his counterparty, as the proxy endpoint expects.
    expect(callFunnelAction).toHaveBeenCalledWith(
      'token',
      { method: 'POST', path: '/staff/proxy/buyer/pile-offers/r1/accept' },
      { buyerCounterpartyId: 'cp-1', callNote: 'He agreed' },
    );
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Other side: → Hold');
  });

  it('will not send without the note the endpoint needs, and says so', async () => {
    const { user } = await openB4();
    await user.click(screen.getByRole('button', { name: 'Rate sent to buyer' }));
    await user.click(screen.getByRole('button', { name: 'Rate given to him' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Call note/);
    expect(callFunnelAction).not.toHaveBeenCalled();
  });

  it("shows the server's refusal and keeps the popup open", async () => {
    const { user } = await openB4();
    const { ApiError } = await import('../src/api/errors');
    vi.mocked(callFunnelAction).mockRejectedValue(
      new ApiError({
        code: 'VALIDATION_FAILED',
        message: 'This quote is not waiting on Sales — it has already been given.',
        retryable: false,
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Rate sent to buyer' }));
    await user.type(screen.getByLabelText(/Call note/), 'Gave him the rate');
    await user.click(screen.getByRole('button', { name: 'Rate given to him' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('already been given');
    expect(screen.getByRole('region', { name: /Details of/ })).toBeInTheDocument();
    expect(getFunnelCounts).toHaveBeenCalledTimes(1); // nothing moved, nothing refetched
  });

  it('a long form lives on its desk screen: the popup links there instead of copying it', async () => {
    const user = userEvent.setup();
    vi.mocked(getFunnelRows).mockResolvedValue(
      rowsOf('b4', 'Send confirmation', [
        row('po:1', {
          stage: 's3',
          kind: 'po',
          actions: [
            action({
              key: 'dispatch_info',
              label: 'Dispatch details',
              call: { method: 'POST', path: '/staff/purchase/pos/p1/seller-dispatched' },
            }),
          ],
        }),
      ]),
    );
    renderPage();
    await user.click(await screen.findByRole('button', { name: /Send confirmation/ }));
    await user.click(await screen.findByRole('button', { name: /Sharma Traders/ }));
    const link = screen.getByRole('link', { name: 'Open on the Purchase screen' });
    expect(link).toHaveAttribute('href', '/purchase/dispatch');
  });
});

describe('a clock the Controller has switched on (Phase 4)', () => {
  it("names itself in the server's words, in red once it has run out, on the row and in the popup", async () => {
    const user = userEvent.setup();
    const at = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
    vi.mocked(getFunnelRows).mockResolvedValue(
      rowsOf('b4', 'Send confirmation', [
        row('ask:7', {
          late: true,
          due: { kind: 'chase_by', label: 'Chase by', at, late: true },
          actions: [],
        }),
      ]),
    );
    renderPage();
    await user.click(await screen.findByRole('button', { name: /Send confirmation/ }));
    const summary = await screen.findByRole('button', { name: /Sharma Traders/ });
    const onRow = within(summary).getByText(/Chase by: 3 hours overdue/);
    expect(onRow.className).toMatch(/text-danger-600/);
    await user.click(summary);
    const popup = screen.getByRole('region', { name: /Details of/ });
    expect(within(popup).getByText(/Chase by: 3 hours overdue/).className).toMatch(
      /text-danger-600/,
    );
  });

  it('shows no time at all on a row whose stage has no clock', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /Send confirmation/ }));
    const summary = await screen.findByRole('button', { name: /Sharma Traders/ });
    expect(within(summary).queryByText(/overdue|due in/)).toBeNull();
  });
});

describe('party search', () => {
  it('finds a buyer by name and offers him', async () => {
    const user = userEvent.setup();
    vi.mocked(searchFunnelParties).mockResolvedValue([
      { id: 'b-9', firm: 'Dhar Kisan Bhandar', town: 'Dhar' },
    ]);
    renderPage();
    await screen.findByRole('button', { name: /Order confirmed/ });
    await user.type(screen.getByLabelText(/Find a buyer/), 'Dh');
    expect(await screen.findByRole('button', { name: /Dhar Kisan Bhandar/ })).toBeInTheDocument();
    expect(searchFunnelParties).toHaveBeenCalledWith('token', 'buyers', 'Dh');
  });
});

describe('a phone-sized screen (class-level check; a real 360 × 640 / 320 × 568 viewport is NOT RUN)', () => {
  it.each([360, 320])(
    'at %i px wide: tap targets are 44 px, inputs 16 px, nothing has a fixed width',
    async (width) => {
      Object.defineProperty(window, 'innerWidth', { value: width, configurable: true });
      const user = userEvent.setup();
      const { container } = renderPage();
      await user.click(await screen.findByRole('button', { name: /Send confirmation/ }));
      await user.click(await screen.findByRole('button', { name: /Sharma Traders/ }));
      await user.click(screen.getByRole('button', { name: 'Rate sent to buyer' }));

      const targets = [...container.querySelectorAll('button, a')] as HTMLElement[];
      expect(targets.length).toBeGreaterThan(5);
      const small = targets
        .filter((el) => !/\bmin-h-(11|12|14|16|20|24)\b/.test(el.className))
        .map((el) => el.textContent);
      expect(small).toEqual([]);

      const fields = [
        ...container.querySelectorAll('input:not([type=checkbox]), textarea, select'),
      ] as HTMLElement[];
      expect(fields.length).toBeGreaterThan(0);
      expect(fields.filter((el) => !/\btext-base\b/.test(el.className))).toEqual([]);
      expect(fields.filter((el) => !/\bmin-h-11\b/.test(el.className))).toEqual([]);

      // Nothing is given a fixed pixel width that could push the page sideways.
      const fixed = [...container.querySelectorAll('*')].filter((el) =>
        /(^|\s)(w|min-w|max-w)-\[\d+px\]/.test(el.getAttribute('class') ?? ''),
      );
      expect(fixed).toEqual([]);
      // Text may wrap and shrink.
      expect(container.querySelector('.min-w-0')).not.toBeNull();
      expect(container.querySelector('table')).toBeNull(); // rows are stacked cards, not a sideways-scrolling table
    },
  );
});
