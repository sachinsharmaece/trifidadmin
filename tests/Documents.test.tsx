import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { useAuth } from '../src/auth/AuthContext';
import { ApiError } from '../src/api/errors';
import { downloadFromApi, uploadFile } from '../src/api/files';
import { getServerSwitches } from '../src/api/funnel';
import { ToastProvider } from '../src/components/ui/Toast';
import { DocumentField } from '../src/components/DocumentField';
import { FileUpload } from '../src/components/FileUpload';
import { handlingFor, missingField, type InlineForm } from '../src/desks/funnel/actionForms';
import { DispatchButton, MarkBilledButton } from '../src/desks/sales/BuyerStageActions';
import type { SalesOrderRow } from '../src/api/sales';
import { resetSwitchesCache } from '../src/lib/useSwitches';
import { useState } from 'react';

/** Funnel Phase 6 — attaching documents. The server decides what is kept and required; these check what is drawn and sent. */

vi.mock('../src/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('../src/api/files', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/files')>()),
  uploadFile: vi.fn(),
  downloadFromApi: vi.fn(),
}));
vi.mock('../src/api/funnel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/api/funnel')>()),
  getServerSwitches: vi.fn(),
}));

const SWITCHES = { paymentMakerChecker: false, fileStorage: true, requireDocumentFiles: false };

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
  resetSwitchesCache();
  vi.mocked(uploadFile).mockReset().mockResolvedValue({ fileId: 'f1' });
  vi.mocked(downloadFromApi).mockReset().mockResolvedValue(undefined);
  vi.mocked(getServerSwitches)
    .mockReset()
    .mockResolvedValue({ ...SWITCHES });
});
afterEach(() => vi.unstubAllGlobals());

const png = (name = 'bill.png', type = 'image/png') =>
  new File([new Uint8Array([1, 2, 3])], name, { type });

function Harness({ purpose = 'seller_bill' as const }) {
  const [value, setValue] = useState('');
  return <FileUpload label="Seller's bill" purpose={purpose} value={value} onChange={setValue} />;
}

describe('FileUpload', () => {
  it('uploads the chosen picture for its purpose, then shows it as attached and lets it be removed', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.upload(screen.getByLabelText("Seller's bill"), png());
    await waitFor(() => expect(uploadFile).toHaveBeenCalledTimes(1));
    expect(vi.mocked(uploadFile).mock.calls[0]![2]).toBe('seller_bill');
    expect(await screen.findByText(/Attached: bill.png/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.getByLabelText("Seller's bill")).toBeInTheDocument();
  });

  it('refuses a file that is not a JPEG, PNG or PDF, before uploading anything', async () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("Seller's bill"), {
      target: { files: [new File(['x'], 'run.exe', { type: 'application/x-msdownload' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(/Only JPEG, PNG or PDF/);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it('refuses a file over 10 MB', async () => {
    render(<Harness />);
    const big = new File([new Uint8Array(1)], 'big.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(screen.getByLabelText("Seller's bill"), { target: { files: [big] } });
    expect(await screen.findByRole('alert')).toHaveTextContent(/10 MB/);
    expect(uploadFile).not.toHaveBeenCalled();
  });

  it("shows the server's refusal in its own words and attaches nothing", async () => {
    vi.mocked(uploadFile).mockRejectedValue(
      new ApiError({
        code: 'FILE_STORAGE_NOT_CONFIGURED',
        message: 'File storage is not set up on this server yet.',
      }),
    );
    const user = userEvent.setup();
    render(<Harness />);
    await user.upload(screen.getByLabelText("Seller's bill"), png());
    expect(await screen.findByRole('alert')).toHaveTextContent(/not set up on this server/);
    expect(screen.queryByText(/Attached/)).toBeNull();
  });
});

describe('DocumentField — only where files can be kept', () => {
  function Field({ neverRequired = false }: { neverRequired?: boolean }) {
    const [value, setValue] = useState('');
    return (
      <DocumentField
        label="Marg bill"
        purpose="marg_bill"
        value={value}
        onChange={setValue}
        neverRequired={neverRequired}
      />
    );
  }

  it('is not drawn when the server cannot keep files (production, for now)', async () => {
    vi.mocked(getServerSwitches).mockResolvedValue({ ...SWITCHES, fileStorage: false });
    render(<Field />);
    await waitFor(() => expect(getServerSwitches).toHaveBeenCalled());
    expect(screen.queryByLabelText(/Marg bill/)).toBeNull();
  });

  it('is drawn, and marked required only while the server requires documents', async () => {
    vi.mocked(getServerSwitches).mockResolvedValue({ ...SWITCHES, requireDocumentFiles: true });
    render(<Field />);
    const label = await screen.findByText('Marg bill');
    expect(label.parentElement).toHaveTextContent('*');
  });

  it('is not marked required when the file is welcome now but only needed later', async () => {
    vi.mocked(getServerSwitches).mockResolvedValue({ ...SWITCHES, requireDocumentFiles: true });
    render(<Field neverRequired />);
    const label = await screen.findByText('Marg bill');
    expect(label.parentElement).not.toHaveTextContent('*');
  });
});

const action = { key: 'x' } as const;
const asForm = (h: ReturnType<typeof handlingFor>): InlineForm => h as InlineForm;
const ROW = { kind: 'so' };

describe('the funnel forms that carry a file', () => {
  it("the seller's bill gets an optional file field only where files can be kept", () => {
    const without = asForm(handlingFor({ ...action, key: 'seller_billed' }, ROW));
    expect(without.fields.some((f) => f.kind === 'file')).toBe(false);

    const withFiles = asForm(
      handlingFor({ ...action, key: 'seller_billed' }, ROW, null, {
        available: true,
        required: true,
      }),
    );
    const field = withFiles.fields.find((f) => f.kind === 'file');
    expect(field).toMatchObject({ name: 'fileId', purpose: 'seller_bill' });
    expect(field?.required).toBeFalsy(); // needed for his payout, not for recording the invoice
    const values = {
      invoiceNo: 'I-1',
      date: '2026-11-10',
      ewayNo: 'E-1',
      callNote: 'n',
      fileId: 'f9',
    };
    expect(withFiles.build(values, {} as never)).toMatchObject({ fileId: 'f9' });
    expect(withFiles.build({ ...values, fileId: '' }, {} as never)).not.toHaveProperty('fileId');
    expect(missingField(withFiles, { ...values, fileId: '' })).toBeNull();
  });

  it('the Marg bill needs its file only while the server requires one', () => {
    const optional = asForm(
      handlingFor({ ...action, key: 'marg_bill' }, ROW, null, { available: true, required: false }),
    );
    expect(optional.fields.find((f) => f.name === 'fileId')?.required).toBeFalsy();

    const required = asForm(
      handlingFor({ ...action, key: 'marg_bill' }, ROW, null, { available: true, required: true }),
    );
    expect(required.fields.find((f) => f.name === 'fileId')).toMatchObject({
      purpose: 'marg_bill',
      required: true,
    });
    const values = {
      margInvoiceNo: 'M-1',
      date: '2026-11-10',
      value: '1000.50',
      ewayNo: 'E-1',
      fileId: '',
    };
    expect(missingField(required, values)).toMatch(/Marg bill/);
    expect(required.build({ ...values, fileId: 'f2' }, {} as never)).toEqual({
      margInvoiceNo: 'M-1',
      date: '2026-11-10',
      valuePaise: 100050,
      ewayNo: 'E-1',
      fileId: 'f2',
    });
    // The ₹5 value is still keyed beside it.
    expect(required.fields.find((f) => f.name === 'value')?.hint).toMatch(/within ₹5/);
  });

  it('without storage the forms are exactly what they were', () => {
    const marg = asForm(handlingFor({ ...action, key: 'marg_bill' }, ROW));
    expect(marg.fields.map((f) => f.name)).toEqual(['margInvoiceNo', 'date', 'value', 'ewayNo']);
    const seller = asForm(handlingFor({ ...action, key: 'seller_billed' }, ROW));
    expect(seller.fields.map((f) => f.name)).toEqual(['invoiceNo', 'date', 'ewayNo', 'callNote']);
  });
});

const ORDER = {
  soId: 's1',
  soNo: 'SO-0001',
  state: 'inspected',
  totalPaise: 500000,
  updatedAt: '2026-11-14T10:00:00.000Z',
} as unknown as SalesOrderRow;

const renderButtons = (node: React.ReactNode) =>
  render(
    <MemoryRouter>
      <ToastProvider>{node}</ToastProvider>
    </MemoryRouter>,
  );

describe('the older desk forms', () => {
  it('Mark billed cannot be sent without the Marg bill while the server requires one', async () => {
    vi.mocked(getServerSwitches).mockResolvedValue({ ...SWITCHES, requireDocumentFiles: true });
    const user = userEvent.setup();
    renderButtons(<MarkBilledButton order={ORDER} onDone={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Mark billed' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Marg invoice number/), 'M-1');
    await user.type(within(dialog).getByLabelText(/E-way bill number/), 'E-1');
    await user.type(within(dialog).getByLabelText(/Call note/), 'Keyed it');
    await waitFor(() => expect(within(dialog).getByLabelText(/Marg bill/)).toBeInTheDocument());
    expect(within(dialog).getByRole('button', { name: 'Mark billed' })).toBeDisabled();

    await user.upload(within(dialog).getByLabelText(/Marg bill/), png('marg.png'));
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Mark billed' })).toBeEnabled(),
    );
  });

  it('Mark billed needs no file while the switch is off — as before', async () => {
    const user = userEvent.setup();
    renderButtons(<MarkBilledButton order={ORDER} onDone={vi.fn()} />);
    await user.click(await screen.findByRole('button', { name: 'Mark billed' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Marg invoice number/), 'M-1');
    await user.type(within(dialog).getByLabelText(/E-way bill number/), 'E-1');
    await user.type(within(dialog).getByLabelText(/Call note/), 'Keyed it');
    expect(within(dialog).getByRole('button', { name: 'Mark billed' })).toBeEnabled();
  });

  it('Move to billed is gone while the server requires documents', async () => {
    vi.mocked(getServerSwitches).mockResolvedValue({ ...SWITCHES, requireDocumentFiles: true });
    renderButtons(
      <MarkBilledButton order={{ ...ORDER, state: 'po_released' }} onDone={vi.fn()} skipSteps />,
    );
    await waitFor(() => expect(getServerSwitches).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Move to billed' })).toBeNull(),
    );
  });

  it('Dispatch needs the LR or bus photo while the server requires one', async () => {
    vi.mocked(getServerSwitches).mockResolvedValue({ ...SWITCHES, requireDocumentFiles: true });
    const user = userEvent.setup();
    renderButtons(
      <DispatchButton order={{ ...ORDER, state: 'billed_in_marg' }} onDone={vi.fn()} />,
    );
    await user.click(await screen.findByRole('button', { name: 'Dispatch' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/LR number/), 'LR-1');
    await user.type(within(dialog).getByLabelText(/Call note/), 'Gone');
    await waitFor(() =>
      expect(
        within(dialog).getByLabelText(/Photo of the LR slip or bus ticket/),
      ).toBeInTheDocument(),
    );
    expect(within(dialog).getByRole('button', { name: 'Dispatch' })).toBeDisabled();
  });
});

describe('the API calls', () => {
  it('uploadFile asks for the file, then sends the bytes under their own type', async () => {
    const { uploadFile: realUpload } =
      await vi.importActual<typeof import('../src/api/files')>('../src/api/files');
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        const data =
          calls.length === 1 ? { fileId: 'f77', uploadUrl: '/api/v1/files/f77/content' } : {};
        return new Response(JSON.stringify({ data, meta: { correlationId: 'c' } }), {
          status: 200,
        });
      }),
    );
    const file = png('a.png');
    const result = await realUpload('tok', file, 'marg_bill');
    expect(result).toEqual({ fileId: 'f77' });
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url).toMatch(/\/files$/);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      mime: 'image/png',
      sizeBytes: 3,
      purpose: 'marg_bill',
    });
    expect(calls[1]!.url).toMatch(/\/files\/f77\/content$/);
    expect(calls[1]!.init.method).toBe('PUT');
    expect(calls[1]!.init.body).toBe(file);
    expect((calls[1]!.init.headers as Record<string, string>)['Content-Type']).toBe('image/png');
  });

  it('downloadFromApi turns a refusal into the same error as everything else', async () => {
    const { downloadFromApi: realDownload } =
      await vi.importActual<typeof import('../src/api/files')>('../src/api/files');
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ error: { code: 'NOT_VISIBLE', message_en: 'Not found.' } }),
            { status: 404 },
          ),
      ),
    );
    await expect(realDownload('tok', '/files/x/content', 'x.pdf')).rejects.toMatchObject({
      code: 'NOT_VISIBLE',
      message: 'Not found.',
    });
  });
});
