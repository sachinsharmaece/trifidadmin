import { useId, useState } from 'react';
import { ACCEPTED_FILE_TYPES, MAX_FILE_BYTES, uploadFile, type FilePurpose } from '../api/files';
import { ApiError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import { Button } from './ui/Button';

/**
 * Funnel Phase 6 — attach a photo or PDF. The file goes up as soon as it is chosen and the form
 * gets back the file's id; nothing is attached to a record until the form itself is sent. Only
 * JPEG, PNG or PDF up to 10 MB are offered — the server checks the file's own bytes again, so this
 * only saves a person waiting on an upload that cannot be accepted.
 */
export function FileUpload({
  label,
  purpose,
  value,
  onChange,
  required = false,
  hint,
  disabled = false,
}: {
  label: string;
  purpose: FilePurpose;
  /** The id of the uploaded file, or empty. */
  value: string;
  onChange: (fileId: string) => void;
  required?: boolean;
  hint?: string;
  disabled?: boolean;
}) {
  const { callApi } = useAuth();
  const id = useId();
  const [name, setName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(file: File | undefined): Promise<void> {
    if (!file) return;
    setError(null);
    if (!(ACCEPTED_FILE_TYPES as readonly string[]).includes(file.type)) {
      setError('Only JPEG, PNG or PDF files can be attached.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('That file is over the 10 MB limit.');
      return;
    }
    setBusy(true);
    try {
      const uploaded = await callApi((token) => uploadFile(token, file, purpose));
      setName(file.name);
      onChange(uploaded.fileId);
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'The upload failed. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="text-danger-500"> *</span>}
      </label>
      {value ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="min-w-0 text-base break-all text-slate-800">
            Attached{name ? `: ${name}` : ''}
          </span>
          <Button
            variant="ghost"
            className="min-h-11"
            disabled={disabled || busy}
            onClick={() => {
              setName(null);
              onChange('');
            }}
          >
            Remove
          </Button>
        </div>
      ) : (
        <input
          id={id}
          type="file"
          accept={ACCEPTED_FILE_TYPES.join(',')}
          disabled={disabled || busy}
          className="block w-full min-w-0 text-base text-slate-900 file:mr-3 file:min-h-11 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-2"
          onChange={(event) => {
            void choose(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      )}
      {busy && <p className="mt-1 text-sm text-slate-500">Uploading…</p>}
      {error && (
        <p role="alert" className="mt-1 text-sm break-words text-danger-600">
          {error}
        </p>
      )}
      {hint && !error && <p className="mt-1 text-sm text-slate-500">{hint}</p>}
    </div>
  );
}
