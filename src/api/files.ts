import { env } from '../lib/env';
import { apiFetch } from './client';
import { ApiError } from './errors';

/**
 * Funnel Phase 6 — documents (trifidserverapp `modules/file`). A file is made in two steps: ask for
 * it (what it is and what it is for), then send the bytes. What may be opened, and by whom, is the
 * server's to say; this file only carries the calls.
 */
export type FilePurpose = 'general' | 'seller_bill' | 'marg_bill' | 'dispatch_photo';

/** What the server accepts — checked here only so a person is told before waiting on an upload. */
export const ACCEPTED_FILE_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export async function uploadFile(
  accessToken: string,
  file: File,
  purpose: FilePurpose,
): Promise<{ fileId: string }> {
  const made = await apiFetch<{ fileId: string }>('/files', {
    method: 'POST',
    body: { mime: file.type, sizeBytes: file.size, purpose },
    accessToken,
  });
  await apiFetch(`/files/${made.fileId}/content`, {
    method: 'PUT',
    rawBody: file,
    rawContentType: file.type,
    accessToken,
  });
  return { fileId: made.fileId };
}

/**
 * Fetches a file the server makes or keeps (a PDF, an uploaded bill) with the person's sign-in and
 * saves it through the browser. A link cannot do this: the server checks who is asking each time.
 */
export async function downloadFromApi(
  accessToken: string,
  path: string,
  fallbackName: string,
): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${env.apiBaseUrl}${path}`, {
      credentials: 'include',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    throw new ApiError({
      code: 'NETWORK_ERROR',
      message: 'Could not reach the server. Check your connection and try again.',
      retryable: true,
    });
  }
  if (!response.ok) {
    const json = (await response.json().catch(() => null)) as {
      error?: { code?: ApiError['code']; message_en?: string };
    } | null;
    throw new ApiError({
      code: json?.error?.code ?? 'INTERNAL_ERROR',
      message: json?.error?.message_en ?? 'Could not download the file. Please try again.',
      retryable: response.status >= 500,
    });
  }
  const blob = await response.blob();
  const named = /filename="([^"]+)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1];
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = named ?? fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
