import { useState } from 'react';
import { FiDownload } from 'react-icons/fi';
import { downloadFromApi } from '../../api/files';
import { ApiError } from '../../api/errors';
import type { PoStageItem } from '../../api/purchase';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';

/**
 * "Download PDF" on a purchase order. Funnel Phase 6: the PDF is made on the server from the same
 * seller-side data as before (the seller's own rate and amounts — never a buyer, a buyer rate or a
 * margin) and saved straight from the button; the browser's print dialog is no longer involved.
 */
export function PoPdfButton({ po }: { po: Pick<PoStageItem, 'poId' | 'poNo'> }) {
  const { callApi } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await callApi((token) =>
        downloadFromApi(
          token,
          `/staff/purchase/pos/${encodeURIComponent(po.poId)}/pdf`,
          `${po.poNo}.pdf`,
        ),
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Could not prepare this purchase order.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        size="sm"
        variant="secondary"
        icon={<FiDownload />}
        loading={busy}
        onClick={() => void download()}
      >
        Download PDF
      </Button>
      {error && (
        <span role="alert" className="text-xs text-danger-600">
          {error}
        </span>
      )}
    </span>
  );
}
