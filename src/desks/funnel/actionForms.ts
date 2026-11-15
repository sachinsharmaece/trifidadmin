import type { FunnelFormOptions, FunnelRow, FunnelRowAction } from '../../api/funnel';
import type { FilePurpose } from '../../api/files';
import { orderedLeakReasons } from '../../lib/useFormOptions';

/**
 * Funnel Phase 3 — how a live action is pressed from the popup.
 *
 * The SERVER decides which actions exist, who may press them and which existing endpoint each
 * one calls (`FunnelRowAction.call`). This file only says what a person must fill in before that
 * call, and how it becomes the body that endpoint already expects — the same bodies the desk
 * screens' own buttons send. An action with a long form on its own desk screen (a quote, a
 * pile confirmation, a dispatch…) is not copied here; it opens that screen.
 */

export type FieldKind =
  'text' | 'textarea' | 'number' | 'date' | 'checkbox' | 'rupees' | 'select' | 'file';

export interface FormField {
  name: string;
  label: string;
  kind: FieldKind;
  required?: boolean;
  hint?: string;
  /** For a `select`: the choices, as the server listed them. */
  options?: Array<{ value: string; label: string }>;
  /** For a `file`: what the document is for (decides who may open it). */
  purpose?: FilePurpose;
}

export type FormValues = Record<string, string | boolean>;

/** The row an action is pressed on — what a body may need that is not typed in. */
export type ActionRowContext = Pick<FunnelRow, 'kind' | 'ids' | 'party' | 'boxes' | 'quantity'>;

export interface InlineForm {
  type: 'form';
  submitLabel: string;
  /** Destructive: drawn in the danger colour. */
  danger?: boolean;
  fields: FormField[];
  /** Starting values (from the row). */
  initial?: (row: ActionRowContext) => FormValues;
  build: (values: FormValues, row: ActionRowContext) => unknown;
}

export interface DeskLink {
  type: 'desk';
  /** "Open on the Purchase screen". */
  label: string;
  to: (row: ActionRowContext) => string;
}

export type ActionHandling = InlineForm | DeskLink;

const callNote: FormField = {
  name: 'callNote',
  label: 'Call note',
  kind: 'textarea',
  required: true,
  hint: 'One line on what was said. Kept on the record with your name.',
};

const text = (values: FormValues, name: string): string => String(values[name] ?? '').trim();
const buyerOf = (row: ActionRowContext): string => row.party?.counterpartyId ?? '';

/** A call note and nothing else: the shape most Sales stage buttons share. */
const noteOnly = (submitLabel: string, danger = false): InlineForm => ({
  type: 'form',
  submitLabel,
  danger,
  fields: [callNote],
  build: (values) => ({ callNote: text(values, 'callNote') }),
});

/** The buyer's word on a pile deal or an ask: the proxy endpoints name him by his counterparty. */
const buyerWord = (submitLabel: string, danger = false): InlineForm => ({
  type: 'form',
  submitLabel,
  danger,
  fields: [callNote],
  build: (values, row) => ({
    buyerCounterpartyId: buyerOf(row),
    callNote: text(values, 'callNote'),
  }),
});

const open = (label: string, to: (row: ActionRowContext) => string): DeskLink => ({
  type: 'desk',
  label,
  to,
});

/**
 * Handling by action key. Where one action has a different handling per kind of row (a buyer's
 * yes on an ask needs his choice of quotes; on a pile deal it does not), use `forKind`.
 */
/** Funnel Phase 6 — can the server keep files, and are they required? Without storage no upload is offered. */
export interface FileSettings {
  available: boolean;
  required: boolean;
}
const NO_FILES: FileSettings = { available: false, required: false };

/** The seller's bill: his invoice number, date and e-way bill, and the bill itself as a file when files can be kept. */
function sellerBilledForm(files: FileSettings): InlineForm {
  const fields: FormField[] = [
    { name: 'invoiceNo', label: 'Seller’s invoice number', kind: 'text', required: true },
    { name: 'date', label: 'Invoice date', kind: 'date', required: true },
    { name: 'ewayNo', label: 'E-way bill number', kind: 'text', required: true },
  ];
  if (files.available) {
    fields.push({
      name: 'fileId',
      label: 'Seller’s bill (photo or PDF)',
      kind: 'file',
      purpose: 'seller_bill',
      hint: files.required
        ? 'Needed before he can be paid. You can also attach it later.'
        : 'Optional. You can also attach it later.',
    });
  }
  fields.push(callNote);
  return {
    type: 'form',
    submitLabel: 'Seller has billed',
    fields,
    build: (values) => ({
      invoiceNo: text(values, 'invoiceNo'),
      date: text(values, 'date'),
      ewayNo: text(values, 'ewayNo'),
      ...(text(values, 'fileId') ? { fileId: text(values, 'fileId') } : {}),
      callNote: text(values, 'callNote'),
    }),
  };
}

/** The Marg bill: the number, date, value (within ₹5 of the order) and e-way bill, and the bill as a file. */
function margBillForm(files: FileSettings): InlineForm {
  const fields: FormField[] = [
    { name: 'margInvoiceNo', label: 'Marg invoice number', kind: 'text', required: true },
    { name: 'date', label: 'Invoice date', kind: 'date', required: true },
    {
      name: 'value',
      label: 'Invoice value (₹)',
      kind: 'rupees',
      required: true,
      hint: 'Must match the order within ₹5.',
    },
    { name: 'ewayNo', label: 'E-way bill number', kind: 'text', required: true },
  ];
  if (files.available) {
    fields.push({
      name: 'fileId',
      label: 'Marg bill (photo or PDF)',
      kind: 'file',
      purpose: 'marg_bill',
      required: files.required,
    });
  }
  return {
    type: 'form',
    submitLabel: 'Key the Marg bill',
    fields,
    build: (values) => ({
      margInvoiceNo: text(values, 'margInvoiceNo'),
      date: text(values, 'date'),
      valuePaise: Math.round(Number(values.value) * 100),
      ewayNo: text(values, 'ewayNo'),
      ...(text(values, 'fileId') ? { fileId: text(values, 'fileId') } : {}),
    }),
  };
}

const INLINE: Record<string, ActionHandling> = {
  raise_inquiry: {
    type: 'form',
    submitLabel: 'He wants it',
    fields: [
      { name: 'qty', label: 'Boxes he wants', kind: 'number', required: true },
      { ...callNote, required: false, hint: 'Optional.' },
    ],
    initial: (row) => ({ qty: String(row.quantity.moqBoxes ?? 1) }),
    build: (values, row) => ({
      buyerCounterpartyId: buyerOf(row),
      qty: Number(values.qty),
      ...(text(values, 'callNote') ? { callNote: text(values, 'callNote') } : {}),
    }),
  },
  sent_to_buyer: noteOnly('Rate given to him'),
  buyer_no: buyerWord('He walks away', true),
  payment_details: {
    type: 'form',
    submitLabel: 'Point this payment at this order',
    fields: [],
    build: (_values, row) => ({ soIds: [row.ids.soId] }),
  },
  accounts_confirm: {
    type: 'form',
    submitLabel: 'Post the credit',
    fields: [
      { name: 'utr', label: 'UTR from the bank statement', kind: 'text', required: true },
      { name: 'remitterAccountNumber', label: 'His account number', kind: 'text', required: true },
      {
        name: 'remitterIfsc',
        label: 'His bank’s IFSC',
        kind: 'text',
        required: true,
        hint: '11 characters.',
      },
    ],
    build: (values) => ({
      utr: text(values, 'utr'),
      remitterAccountNumber: text(values, 'remitterAccountNumber'),
      remitterIfsc: text(values, 'remitterIfsc').toUpperCase(),
    }),
  },
  b6_leak: noteOnly('He dropped out', true),
  seller_billed: sellerBilledForm({ available: false, required: false }),
  dock_goods_in: {
    type: 'form',
    submitLabel: 'The goods are here',
    fields: [],
    build: () => ({}),
  },
  dock_apply: {
    type: 'form',
    submitLabel: 'Apply the dock result',
    fields: [],
    build: () => ({}),
  },
  confirm_goods_received: {
    type: 'form',
    submitLabel: 'Confirm goods received',
    fields: [
      { name: 'productMatches', label: 'The product is what the PO says', kind: 'checkbox' },
      { name: 'qtyMatches', label: 'The quantity is what the PO says', kind: 'checkbox' },
      { name: 'notes', label: 'Notes', kind: 'textarea', hint: 'Optional.' },
    ],
    initial: () => ({ productMatches: false, qtyMatches: false }),
    build: (values) => ({
      productMatches: values.productMatches === true,
      qtyMatches: values.qtyMatches === true,
      ...(text(values, 'notes') ? { notes: text(values, 'notes') } : {}),
    }),
  },
  marg_bill: margBillForm({ available: false, required: false }),
  delivery_confirmed: noteOnly('Delivery confirmed'),
};

/** The long forms stay on their own desk screens; the popup takes you there. */
const DESK: Record<string, DeskLink> = {
  quote_given: open('Open on the Purchase screen', () => '/purchase/demand'),
  seller_confirm: open('Open on the Purchase screen', () => '/purchase/confirmations'),
  dispatch_info: open('Open on the Purchase screen', () => '/purchase/dispatch'),
  dock_record: open('Open on the Dock screen', () => '/dock'),
  dispatch_to_buyer: open('Open on the Dock screen', () => '/dock'),
  build_seller_payout: open('Open on the Accounts screen', () => '/accounts/payments'),
  release_seller_payout: open('Open on the Accounts screen', () => '/accounts/payments'),
  close_complaint: open('Open on the Controller screen', () => '/controller'),
};

/** A buyer's yes takes his choice of quotes on an ask; on a pile deal it is one word. */
const BUYER_YES_ASK = open('Open his file', (row) => `/sales/buyers/${row.party?.id ?? ''}`);

// ---------------------------------------------------------------------------
// Funnel Phase 5 — the forms that change with a server switch (Gate A, maker-checker).
// ---------------------------------------------------------------------------

/** The action keys whose form uses the bank list or the drop-out reasons. */
export const NEEDS_FORM_OPTIONS: ReadonlySet<string> = new Set(['payment_details', 'b6_leak']);

/**
 * Sales enters the payment details: which TriFid bank it went into, the UTR, the amount. The amount is
 * left empty for "the whole balance of the order"; the bank is asked for only when Accounts has a list.
 */
function gatePaymentDetailsForm(options: FunnelFormOptions | null): InlineForm {
  const banks = options?.banks ?? [];
  const fields: FormField[] = [];
  if (banks.length > 0) {
    fields.push({
      name: 'bankAccountId',
      label: 'TriFid bank account it went into',
      kind: 'select',
      required: true,
      options: banks.map((b) => ({
        value: b.id,
        label: `${b.label} (${b.bankName} ••${b.accountLast4})`,
      })),
    });
  }
  fields.push(
    { name: 'utr', label: 'UTR he gave you', kind: 'text', required: true },
    {
      name: 'amount',
      label: 'Amount he sent (₹)',
      kind: 'rupees',
      hint: 'Leave empty for the whole balance of this order.',
    },
    callNote,
  );
  return {
    type: 'form',
    submitLabel: 'Send for Accounts to confirm',
    fields,
    build: (values) => ({
      utr: text(values, 'utr'),
      ...(text(values, 'amount') ? { amountPaise: Math.round(Number(values.amount) * 100) } : {}),
      ...(text(values, 'bankAccountId') ? { bankAccountId: text(values, 'bankAccountId') } : {}),
      callNote: text(values, 'callNote'),
    }),
  };
}

/** He dropped out after saying yes. With Gate A on the reason is one of a list, not free text. */
function codedDropOutForm(options: FunnelFormOptions): InlineForm {
  return {
    type: 'form',
    submitLabel: 'He dropped out',
    danger: true,
    fields: [
      {
        name: 'reasonCode',
        label: 'Why he dropped out',
        kind: 'select',
        required: true,
        options: orderedLeakReasons(options.b6LeakReasons).map((r) => ({
          value: r.code,
          label: r.label,
        })),
      },
      callNote,
    ],
    build: (values) => ({
      reasonCode: text(values, 'reasonCode'),
      callNote: text(values, 'callNote'),
    }),
  };
}

/**
 * How to press an action. `options` is what the server says about the bank list, the reasons and
 * whether Gate A is on; without it a form is the one the funnel had before Phase 5, and the server
 * decides what is accepted.
 */
export function handlingFor(
  action: Pick<FunnelRowAction, 'key'> & Partial<Pick<FunnelRowAction, 'call'>>,
  row: Pick<FunnelRow, 'kind'>,
  options: FunnelFormOptions | null = null,
  files: FileSettings = NO_FILES,
): ActionHandling | null {
  if (action.key === 'buyer_yes') {
    return row.kind === 'ask' ? BUYER_YES_ASK : buyerWord('He says yes');
  }
  const path = action.call?.path ?? '';
  // The route the server put on the row says which version of the step is live.
  if (action.key === 'payment_details' && path.endsWith('/payment-details')) {
    return gatePaymentDetailsForm(options);
  }
  if (action.key === 'accounts_confirm' && path.endsWith('/confirm-payment')) {
    return {
      ...(INLINE.accounts_confirm as InlineForm),
      submitLabel: 'Confirm and release the PO',
    };
  }
  if (action.key === 'b6_leak' && options?.paymentMakerChecker) {
    return codedDropOutForm(options);
  }
  if (action.key === 'seller_billed') return sellerBilledForm(files);
  if (action.key === 'marg_bill') return margBillForm(files);
  return INLINE[action.key] ?? DESK[action.key] ?? null;
}

/** Values every field starts with: empty text, an unticked box. */
export function initialValues(form: InlineForm, row: ActionRowContext): FormValues {
  const base: FormValues = {};
  for (const field of form.fields) base[field.name] = field.kind === 'checkbox' ? false : '';
  return { ...base, ...(form.initial?.(row) ?? {}) };
}

/** What stops the form being sent, in words — or null when it can go. */
export function missingField(form: InlineForm, values: FormValues): string | null {
  for (const field of form.fields) {
    if (!field.required) continue;
    const value = values[field.name];
    if (typeof value === 'string' && value.trim() === '') return `Fill in “${field.label}”.`;
  }
  return null;
}
