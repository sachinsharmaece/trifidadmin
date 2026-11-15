import { env } from '../lib/env';
import { ApiError, type ErrorCode } from './errors';

interface Envelope<T> {
  data: T;
  meta: { correlationId: string; nextCursor?: string; total?: number } & Record<string, unknown>;
}

interface ErrorEnvelope {
  error: {
    code: ErrorCode;
    message_en: string;
    message_hi?: string;
    field?: string;
    retryable?: boolean;
    correlationId?: string;
    fieldErrors?: { field: string; message: string }[];
    meta?: Record<string, unknown>;
  };
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  accessToken?: string;
  // CH §24.2 — presented again on the money-moving call itself (requireReauth.ts).
  reauthToken?: string;
  // middleware/idempotency.ts requires this on every money/stage-moving POST.
  // Not read by the other calls in this file yet (a pre-existing gap this
  // session did not extend beyond its own new proxy endpoints) — see
  // CHANGELOG.md.
  idempotencyKey?: string;
  // Funnel Phase 6 — send these bytes as the body as they are (a file), under this type, instead of JSON.
  rawBody?: Blob;
  rawContentType?: string;
}

/**
 * One low-level fetch wrapper. It only knows how to talk the API_CONTRACT.md
 * §1 envelope — it does not know about sessions, refresh, or redirects.
 * `auth/AuthContext.tsx` is the layer that reacts to a REAUTH_REQUIRED by
 * attempting a silent refresh.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await apiFetchEnvelope<T>(path, options)).data;
}

/** One page of a list and the cursor for the next (`meta.nextCursor`; absent on the last page). */
export async function apiFetchPage<T>(
  path: string,
  options: RequestOptions = {},
): Promise<{ items: T[]; nextCursor?: string; total?: number; meta?: Record<string, unknown> }> {
  const envelope = await apiFetchEnvelope<T[]>(path, options);
  return {
    items: envelope.data,
    nextCursor: envelope.meta?.nextCursor,
    total: envelope.meta?.total,
    meta: envelope.meta,
  };
}

async function apiFetchEnvelope<T>(path: string, options: RequestOptions): Promise<Envelope<T>> {
  let response: Response;
  try {
    response = await fetch(`${env.apiBaseUrl}${path}`, {
      method: options.method ?? 'GET',
      credentials: 'include', // sends the httpOnly refresh-token cookie
      headers: {
        'Content-Type': options.rawBody
          ? (options.rawContentType ?? 'application/octet-stream')
          : 'application/json',
        ...(options.accessToken ? { Authorization: `Bearer ${options.accessToken}` } : {}),
        ...(options.reauthToken ? { 'X-Reauth-Token': options.reauthToken } : {}),
        ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}),
      },
      body:
        options.rawBody ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
    });
  } catch {
    throw new ApiError({
      code: 'NETWORK_ERROR',
      message: 'Could not reach the server. Check your connection and try again.',
      retryable: true,
    });
  }

  const json = (await response.json().catch(() => null)) as Envelope<T> | ErrorEnvelope | null;

  if (!response.ok || !json || 'error' in json) {
    const error = json && 'error' in json ? json.error : null;
    throw new ApiError({
      code: error?.code ?? 'INTERNAL_ERROR',
      message: error?.message_en ?? 'Something went wrong. Please try again.',
      field: error?.field,
      retryable: error?.retryable ?? response.status >= 500,
      correlationId: error?.correlationId,
      fieldErrors: error?.fieldErrors
        ? Object.fromEntries(error.fieldErrors.map((fe) => [fe.field, fe.message]))
        : undefined,
      meta: error?.meta,
    });
  }

  return json;
}
