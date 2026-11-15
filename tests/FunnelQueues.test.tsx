import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '../src/auth/AuthContext';
import {
  callFunnelAction,
  getAccountsQueue,
  getLogisticsQueue,
  probeFunnelEnabled,
  type AccountsQueueRow,
  type LogisticsQueueRow,
} from '../src/api/funnel';
import { QueueView } from '../src/desks/funnel/QueueView';
import { FunnelGate } from '../src/desks/funnel/FunnelGate';
import { FunnelLink } from '../src/desks/funnel/FunnelLink';
import { SalesNav } from '../src/desks/sales/SalesNav';
import { resetFunnelEnabledCache } from '../src/lib/useFunnelEnabled';

vi.mock('../src/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../src/api/funnel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/funnel')>()),
  getAccountsQueue: vi.fn(),
  getLogisticsQueue: vi.fn(),
  probeFunnelEnabled: vi.fn(),
  callFunnelAction: vi.fn(),
}));
vi.mock('../src/api/sales', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/sales')>()),
  getMspQueue: vi.fn().mockResolvedValue([]),
  getComplaintQueue: vi.fn().mockResolvedValue([]),
}));

const product = {
  productId: 'p1',
  brand: 'ThiaMax',
  technical: 'Thiamethoxam',
  packLabel: '1 LTR',
};
const expiry = { exact: null, band: 'over12', text: 'More than 12 months' };

const accountsRow = (): AccountsQueueRow => ({
  rowId: 'so:1:b6',
  stage: 'b6',
  kind: 'so',
  step: { key: 'confirm_receipt', label: 'Confirm the buyer’s payment' },
  buyer: { id: 'b1', counterpartyId: 'cb1', firm: 'Sharma Traders' },
  seller: { id: 's1', counterpartyId: 'cs1', firm: 'Pooja Distributors' },
  product,
  boxes: { wanted: 10, supplied: 10, available: null, text: null },
  expiry,
  quantity: { moqBoxes: null, baseUnitsPerBox: 20, lotBaseUnits: 200 },
  money: {
    buyerRate: {
      label: 'Buyer rate',
      ratePaise: 42000,
      perBoxPaise: 840000,
      lotValuePaise: 8400000,
    },
    sellerNetRate: {
      label: 'Seller net rate',
      ratePaise: 40000,
      perBoxPaise: 800000,
      lotValuePaise: 8000000,
    },
    orderTotalPaise: 8400000,
  },
  due: {
    kind: 'payment_window',
    label: 'Payment window',
    at: '2026-11-14T08:00:00.000Z',
    late: true,
  },
  late: true,
  tags: ['payment_claim_allocated'],
  detail: null,
  ids: { soId: 's1', upcomingReceiptId: 'u1' },
  actions: [
    {
      key: 'accounts_confirm',
      label: 'Receipt confirmed',
      owner: { desk: 'accounts', label: 'Accounts' },
      state: 'live',
      reason: null,
      call: { method: 'POST', path: '/staff/bank/u1/post' },
      moves: null,
    },
  ],
});

const logisticsRow = (): LogisticsQueueRow => ({
  rowId: 'po:1:s5',
  step: { key: 'dock_check', label: 'Do the dock check' },
  product,
  boxes: { count: 10 },
  expiry,
  fromTown: 'Dewas',
  toTown: 'Ujjain',
  due: null,
  late: false,
  tags: ['received_at_dock', 'inspection_pending'],
  actions: [],
  ids: { poId: 'p1', poNo: 'PO-1' },
});

function queueOf<Row>(key: string, label: string, rows: Row[]) {
  return {
    asOf: '2026-11-14T10:00:00.000Z',
    steps: [{ key, label, count: rows.length, late: rows.length ? 1 : 0 }],
    step: key,
    page: 1,
    pageSize: 25,
    count: rows.length,
    rows,
  };
}

function signIn(employeeId = 'e1') {
  vi.mocked(useAuth).mockReturnValue({
    login: vi.fn(),
    verifyMfa: vi.fn(),
    logout: vi.fn(),
    hasPermission: () => true,
    status: 'authenticated',
    me: { employeeId } as never,
    callApi: ((fn: (token: string) => unknown) => fn('token')) as never,
    sessionExpiredNotice: false,
    dismissSessionExpiredNotice: vi.fn(),
  });
}

beforeEach(() => {
  resetFunnelEnabledCache();
  signIn();
  vi.mocked(probeFunnelEnabled).mockReset().mockResolvedValue(true);
  vi.mocked(callFunnelAction).mockReset().mockResolvedValue({});
  vi.mocked(getAccountsQueue).mockReset();
  vi.mocked(getLogisticsQueue).mockReset();
});

describe('the Accounts queue', () => {
  it('shows both sides and the amounts on one row, and posts the credit with its fields', async () => {
    const user = userEvent.setup();
    vi.mocked(getAccountsQueue).mockResolvedValue(
      queueOf('confirm_receipt', 'Confirm the buyer’s payment', [accountsRow()]),
    );
    render(
      <MemoryRouter>
        <QueueView kind="accounts" />
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole('button', { name: /Confirm the buyer’s payment/ }));
    await user.click(
      await screen.findByRole('button', { name: /Sharma Traders ⇄ Pooja Distributors/ }),
    );
    const popup = screen.getByRole('region', { name: /Details of/ });
    expect(within(popup).getAllByText('Sharma Traders').length).toBeGreaterThan(0);
    expect(within(popup).getByText('Pooja Distributors')).toBeInTheDocument();
    expect(within(popup).getByText('Order total')).toBeInTheDocument();
    expect(within(popup).getByText('₹84,000.00')).toBeInTheDocument();

    await user.click(within(popup).getByRole('button', { name: 'Receipt confirmed' }));
    await user.type(screen.getByLabelText(/UTR from the bank statement/), 'UTR123456');
    await user.type(screen.getByLabelText(/His account number/), '99988877766');
    await user.type(screen.getByLabelText(/IFSC/), 'hdfc0001234');
    await user.click(screen.getByRole('button', { name: 'Post the credit' }));
    await waitFor(() => expect(callFunnelAction).toHaveBeenCalledTimes(1));
    expect(callFunnelAction).toHaveBeenCalledWith(
      'token',
      { method: 'POST', path: '/staff/bank/u1/post' },
      { utr: 'UTR123456', remitterAccountNumber: '99988877766', remitterIfsc: 'HDFC0001234' },
    );
    expect(await screen.findByRole('status')).toHaveTextContent('Receipt confirmed — done.');
  });
});

describe('the Logistics queue', () => {
  it('shows goods, boxes, expiry and the town at each end — no firm and no money', async () => {
    const user = userEvent.setup();
    vi.mocked(getLogisticsQueue).mockResolvedValue(
      queueOf('dock_check', 'Do the dock check', [logisticsRow()]),
    );
    const { container } = render(
      <MemoryRouter>
        <QueueView kind="logistics" />
      </MemoryRouter>,
    );
    await user.click(await screen.findByRole('button', { name: /Do the dock check/ }));
    await user.click(await screen.findByRole('button', { name: /ThiaMax/ }));
    const popup = screen.getByRole('region', { name: /Details of/ });
    expect(within(popup).getByText('Dewas')).toBeInTheDocument();
    expect(within(popup).getByText('Ujjain')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/₹/);
    expect(container.textContent).not.toMatch(/Sharma|Pooja|rate|Order total/i);
  });
});

describe('while the server switch is off', () => {
  it('the gate says the page is not switched on, instead of showing a broken screen', async () => {
    vi.mocked(probeFunnelEnabled).mockResolvedValue(false);
    render(
      <MemoryRouter>
        <FunnelGate>
          <p>the funnel</p>
        </FunnelGate>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/not switched on yet/)).toBeInTheDocument();
    expect(screen.queryByText('the funnel')).toBeNull();
  });

  it('a link to a funnel page draws nothing', async () => {
    vi.mocked(probeFunnelEnabled).mockResolvedValue(false);
    const { container } = render(
      <MemoryRouter>
        <FunnelLink to="/sales/funnels/b1">Open his funnel</FunnelLink>
      </MemoryRouter>,
    );
    await waitFor(() => expect(probeFunnelEnabled).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('the Sales navigation has no "Buyer funnels" entry', async () => {
    vi.mocked(probeFunnelEnabled).mockResolvedValue(false);
    render(
      <MemoryRouter>
        <SalesNav />
      </MemoryRouter>,
    );
    await screen.findByRole('link', { name: /Funnel/ });
    await waitFor(() => expect(probeFunnelEnabled).toHaveBeenCalled());
    expect(screen.queryByRole('link', { name: 'Buyer funnels' })).toBeNull();
    // The existing desk is as it was.
    expect(screen.getByRole('link', { name: 'Funnel' })).toBeInTheDocument();
  });
});

describe('while the server switch is on', () => {
  it('the link and the Sales navigation entry appear, beside the existing Funnel tab', async () => {
    render(
      <MemoryRouter>
        <SalesNav />
        <FunnelLink to="/sales/funnels/b1">Open his funnel</FunnelLink>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('link', { name: 'Buyer funnels' })).toHaveAttribute(
      'href',
      '/sales/funnels',
    );
    expect(screen.getByRole('link', { name: 'Open his funnel' })).toHaveAttribute(
      'href',
      '/sales/funnels/b1',
    );
    expect(screen.getByRole('link', { name: 'Funnel' })).toBeInTheDocument();
  });

  it('asks the server once per person, however many places need the answer', async () => {
    render(
      <MemoryRouter>
        <SalesNav />
        <FunnelLink to="/a">A</FunnelLink>
        <FunnelLink to="/b">B</FunnelLink>
      </MemoryRouter>,
    );
    await screen.findByRole('link', { name: 'A' });
    expect(probeFunnelEnabled).toHaveBeenCalledTimes(1);
  });
});
