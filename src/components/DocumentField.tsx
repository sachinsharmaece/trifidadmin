import type { FilePurpose } from '../api/files';
import { useSwitches } from '../lib/useSwitches';
import { FileUpload } from './FileUpload';

/**
 * Funnel Phase 6 — the file field on the older desk forms. It appears only where the server can keep
 * files, and is marked required only while the server requires documents. `neverRequired` is for a
 * file that is welcome now but only needed later (the seller's bill, needed for his payout).
 */
export function DocumentField({
  label,
  purpose,
  value,
  onChange,
  neverRequired = false,
  hint,
}: {
  label: string;
  purpose: FilePurpose;
  value: string;
  onChange: (fileId: string) => void;
  neverRequired?: boolean;
  hint?: string;
}) {
  const { fileStorage, requireDocumentFiles } = useSwitches();
  if (!fileStorage) return null;
  return (
    <FileUpload
      label={label}
      purpose={purpose}
      value={value}
      onChange={onChange}
      required={requireDocumentFiles && !neverRequired}
      hint={hint}
    />
  );
}

/** Is a file still missing that the server will insist on? Use in a form's `canSubmit`. */
export function useFileMissing(fileId: string, neverRequired = false): boolean {
  const { fileStorage, requireDocumentFiles } = useSwitches();
  return fileStorage && requireDocumentFiles && !neverRequired && fileId === '';
}
