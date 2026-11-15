/**
 * API_CONTRACT.md §1/§10 error envelope, copied from trifid-serverapp
 * (src/shared/errors.ts) per §11.2 — each frontend keeps its own copy rather
 * than sharing a package, so a contract change is a reviewable diff in both
 * places instead of a silent drift.
 */
export type ErrorCode =
  | 'OTP_INVALID'
  | 'OTP_EXPIRED'
  | 'LOCKED_OUT'
  | 'NEW_DEVICE'
  | 'SESSION_REPLACED'
  | 'INVALID_CREDENTIALS'
  | 'ACCOUNT_NOT_ACTIVE'
  | 'ACCOUNT_BLACKLISTED'
  | 'PERMISSION_DENIED'
  | 'NOT_VISIBLE'
  // Phase 5 — the buyer/seller is another team's; meta says the firm and its leader.
  | 'OUT_OF_SCOPE'
  | 'NOT_FOUND'
  | 'REAUTH_REQUIRED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'RATE_LIMITED'
  | 'VALIDATION_FAILED'
  // Phase 3 — a save that needs a person's confirm first; meta.warnings says what.
  | 'CONFIRMATION_REQUIRED'
  // 29 Oct — a product something live still points at; meta.reasons says what.
  | 'PRODUCT_IN_USE'
  // Funnel Phase 6 — no file storage is set up on the server (production, for now).
  | 'FILE_STORAGE_NOT_CONFIGURED'
  | 'INTERNAL_ERROR'
  | 'NETWORK_ERROR'; // client-only: fetch itself failed, no response came back

export class ApiError extends Error {
  code: ErrorCode;
  field?: string;
  retryable: boolean;
  correlationId?: string;
  fieldErrors?: Record<string, string>;
  meta?: Record<string, unknown>;

  constructor(options: {
    code: ErrorCode;
    message: string;
    field?: string;
    retryable?: boolean;
    correlationId?: string;
    fieldErrors?: Record<string, string>;
    meta?: Record<string, unknown>;
  }) {
    super(options.message);
    this.name = 'ApiError';
    this.code = options.code;
    this.field = options.field;
    this.retryable = options.retryable ?? false;
    this.correlationId = options.correlationId;
    this.fieldErrors = options.fieldErrors;
    this.meta = options.meta;
  }
}
