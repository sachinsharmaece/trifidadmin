import { useCallback, useState } from 'react';
import { getAccountsQueue, getLogisticsQueue, type FunnelRowAction } from '../../api/funnel';
import { useAuth } from '../../auth/AuthContext';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { PageHeader } from '../../components/ui/PageHeader';
import { useAsyncData } from '../../lib/useAsyncData';
import { STAGE_LABEL } from './format';
import { modelFromAccounts, modelFromLogistics } from './popupModel';
import { Pager, RowList, type RowEntry } from './RowList';
import { RowPopup } from './RowPopup';
import { StageCards } from './StageCards';

const PAGE_SIZE = 25;

interface QueueData {
  steps: Array<{ key: string; label: string; count: number; late: number }>;
  step: string | null;
  page: number;
  pageSize: number;
  count: number;
  entries: RowEntry[];
}

const COPY = {
  accounts: {
    title: 'Accounts queue',
    subtitle:
      'Your steps only: payments to confirm, Marg bills to key, goods to confirm, sellers to pay.',
  },
  logistics: {
    title: 'Logistics queue',
    subtitle:
      'Your steps only: goods in, dock checks, dispatches to the buyer. No firm and no money here.',
  },
} as const;

/** What an action moved, in words, when the page is a queue and so has no single side. */
function movedText(action: FunnelRowAction): string {
  const parts: string[] = [];
  const stage = (key: string | undefined) =>
    key === 'out' ? 'leaves' : `→ ${STAGE_LABEL[key ?? ''] ?? key}`;
  if (action.moves?.buyerStage) parts.push(`Buyer side: ${stage(action.moves.buyerStage)}.`);
  if (action.moves?.sellerStage) parts.push(`Seller side: ${stage(action.moves.sellerStage)}.`);
  return parts.length ? parts.join(' ') : 'The step is recorded.';
}

/**
 * The Accounts or Logistics desk's own steps from the funnel: a card per step with its count,
 * the rows of the step you tap, and the same in-flow popup and actions as the Sales and Purchase
 * funnels. The server shows each desk only what its wall allows.
 */
export function QueueView({ kind }: { kind: 'accounts' | 'logistics' }) {
  const { callApi } = useAuth();
  const [step, setStep] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const loader = useCallback(async (): Promise<QueueData> => {
    if (kind === 'accounts') {
      const q = await callApi((t) => getAccountsQueue(t, { step, page, pageSize: PAGE_SIZE }));
      return {
        steps: q.steps,
        step: q.step,
        page: q.page,
        pageSize: q.pageSize,
        count: q.count,
        entries: q.rows.map((row) => ({
          id: row.rowId,
          late: row.late,
          model: modelFromAccounts(row),
        })),
      };
    }
    const q = await callApi((t) => getLogisticsQueue(t, { step, page, pageSize: PAGE_SIZE }));
    return {
      steps: q.steps,
      step: q.step,
      page: q.page,
      pageSize: q.pageSize,
      count: q.count,
      entries: q.rows.map((row) => ({
        id: row.rowId,
        late: row.late,
        model: modelFromLogistics(row),
      })),
    };
  }, [callApi, kind, step, page]);
  const { state, retry, refresh } = useAsyncData(loader, () => false, [loader]);

  async function acted(action: FunnelRowAction): Promise<void> {
    setStatus(`${action.label} — done. ${movedText(action)}`);
    setOpenId(null);
    refresh();
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader title={COPY[kind].title} subtitle={COPY[kind].subtitle} />
      {status && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-md border border-brand-200 bg-brand-50 p-3 text-sm break-words text-slate-800"
        >
          {status}
        </p>
      )}
      <AsyncBoundary state={state} onRetry={retry}>
        {(data) => (
          <>
            <StageCards
              stages={data.steps.map((s) => ({
                key: s.key,
                label: s.label,
                tracked: true,
                needsParty: false,
                note: null,
                count: s.count,
                late: s.late,
              }))}
              selected={step}
              partyPicked
              partyWord="party"
              onSelect={(key) => {
                setStep(key);
                setPage(1);
                setOpenId(null);
              }}
            />
            {step &&
              (data.entries.length === 0 ? (
                <p className="text-sm text-slate-500">Nothing at this step.</p>
              ) : (
                <section aria-label="Rows" className="flex min-w-0 flex-col gap-3">
                  <RowList
                    rows={data.entries}
                    openId={openId}
                    onToggle={(id) => setOpenId((c) => (c === id ? null : id))}
                    renderPopup={(entry) => (
                      <RowPopup
                        model={entry.model}
                        onClose={() => setOpenId(null)}
                        onActed={acted}
                      />
                    )}
                  />
                  <Pager
                    page={data.page}
                    pageSize={data.pageSize}
                    count={data.count}
                    onPage={setPage}
                  />
                </section>
              ))}
          </>
        )}
      </AsyncBoundary>
    </div>
  );
}
