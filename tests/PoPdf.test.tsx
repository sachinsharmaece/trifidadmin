import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useAuth } from '../src/auth/AuthContext';
import { ToastProvider } from '../src/components/ui/Toast';
import { ApiError } from '../src/api/errors';
import { downloadFromApi } from '../src/api/files';
import { getPoQueue } from '../src/api/purchase';
import { PoPage } from '../src/desks/purchase/PoPage';

/** Funnel Phase 6 — the PO's "Download PDF" fetches the PDF the server makes and saves it. */

vi.mock('../src/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../src/api/purchase', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/purchase')>()),
  getPoQueue: vi.fn(),
}));
vi.mock('../src/api/files', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/files')>()),
  downloadFromApi: vi.fn(),
}));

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
  vi.mocked(getPoQueue)
    .mockReset()
    .mockResolvedValue([
      {
        poId: 'po1',
        poNo: 'PO-26-0007',
        sellerId: 's1',
        sellerFirm: 'Madhya Bharat Agro Suppliers',
        brand: 'DEMO GrassOut',
        packLabel: '350 ML',
        boxes: 100,
        releasedAt: '2026-11-03T05:30:00.000Z',
        dispatchDueDate: '2026-11-03T05:30:00.000Z',
        hoursLeft: 4,
        invoiceNo: null,
        invoiceDate: null,
        ewayNo: null,
      },
      {
        poId: 'po2',
        poNo: 'PO-26-0008',
        sellerId: 's2',
        sellerFirm: 'Narmada Traders',
        brand: 'DEMO ImidaPro',
        packLabel: '1 L',
        boxes: 20,
        releasedAt: '2026-11-03T06:30:00.000Z',
        dispatchDueDate: '2026-11-03T06:30:00.000Z',
        hoursLeft: 5,
        invoiceNo: null,
        invoiceDate: null,
        ewayNo: null,
      },
    ]);
  vi.mocked(downloadFromApi).mockReset().mockResolvedValue(undefined);
});

// The page also holds the "Seller billed" button, which needs the toast context.
const renderPage = () =>
  render(
    <ToastProvider>
      <PoPage />
    </ToastProvider>,
  );

describe('PO page — Download PDF', () => {
  it('is on every PO row', async () => {
    renderPage();
    await screen.findByText('PO-26-0007');
    expect(screen.getAllByRole('button', { name: 'Download PDF' })).toHaveLength(2);
  });

  it("asks the server for that PO's PDF with the person's sign-in, named after the PO", async () => {
    renderPage();
    const row = (await screen.findByText('PO-26-0008')).closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(downloadFromApi).toHaveBeenCalledTimes(1));
    expect(downloadFromApi).toHaveBeenCalledWith(
      'token',
      '/staff/purchase/pos/po2/pdf',
      'PO-26-0008.pdf',
    );
    // No print dialog, no preview, no overlay.
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByTitle(/Preview of/)).toBeNull();
  });

  it("says so beside the button when the server refuses, in the server's words, and can try again", async () => {
    vi.mocked(downloadFromApi)
      .mockRejectedValueOnce(new ApiError({ code: 'NOT_FOUND', message: 'PO not found.' }))
      .mockResolvedValue(undefined);
    renderPage();
    const row = (await screen.findByText('PO-26-0007')).closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: 'Download PDF' }));
    expect(await within(row).findByRole('alert')).toHaveTextContent('PO not found.');

    fireEvent.click(within(row).getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(within(row).queryByRole('alert')).toBeNull());
    expect(downloadFromApi).toHaveBeenCalledTimes(2);
  });

  it('does not send a second request while the first is still going', async () => {
    let finish: () => void = () => undefined;
    vi.mocked(downloadFromApi).mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    renderPage();
    const row = (await screen.findByText('PO-26-0007')).closest('tr')!;
    const button = within(row).getByRole('button', { name: 'Download PDF' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(downloadFromApi).toHaveBeenCalledTimes(1);
    finish();
    await waitFor(() =>
      expect(within(row).getByRole('button', { name: 'Download PDF' })).toBeEnabled(),
    );
  });
});
