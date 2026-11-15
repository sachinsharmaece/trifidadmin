import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getFunnelCounts,
  getFunnelRows,
  type FunnelCounts,
  type FunnelRowAction,
  type FunnelSide,
} from '../../api/funnel';
import { useAuth } from '../../auth/AuthContext';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { PageHeader } from '../../components/ui/PageHeader';
import { useAsyncData } from '../../lib/useAsyncData';
import { describeMove } from './format';
import { modelFromRow } from './popupModel';
import { PartySearch } from './PartySearch';
import { Pager, RowList } from './RowList';
import { RowPopup } from './RowPopup';
import { StageCards } from './StageCards';

const PAGE_SIZE = 25;

/**
 * One funnel page for both desks: `side` says whose (buyers on Sales, sellers on Purchase) and
 * `partyId`, when set, narrows it to that one party. Cards with a count and "n late", the rows of
 * the stage you tap, and an in-flow popup under the row you tap. The server decides every number,
 * every field and every action; this component only lays them out.
 */
export function FunnelPage({
  side,
  partyId = null,
  basePath,
}: {
  side: FunnelSide;
  partyId?: string | null;
  /** Where this funnel lives (`/sales/funnels`); a picked party is `${basePath}/${id}`. */
  basePath: string;
}) {
  const { callApi } = useAuth();
  const navigate = useNavigate();
  const word = side === 'buyers' ? 'buyer' : 'seller';

  const countsLoader = useCallback(
    () => callApi((token) => getFunnelCounts(token, side, partyId)),
    [callApi, side, partyId],
  );
  const counts = useAsyncData(countsLoader, () => false, [countsLoader]);

  // Fresher counts, fetched after an action; dropped whenever the funnel itself changes.
  const [fresh, setFresh] = useState<FunnelCounts | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const [rowsKey, setRowsKey] = useState(0);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setFresh(null);
    setStage(null);
    setPage(1);
    setOpenId(null);
    setStatus(null);
  }, [side, partyId]);

  const rowsLoader = useCallback(
    () =>
      stage
        ? callApi((token) =>
            getFunnelRows(token, side, stage, { partyId, page, pageSize: PAGE_SIZE }),
          )
        : Promise.resolve(null),
    [callApi, side, stage, partyId, page],
  );
  const rows = useAsyncData(rowsLoader, () => false, [rowsLoader, rowsKey]);

  function choose(key: string): void {
    setStage(key);
    setPage(1);
    setOpenId(null);
  }

  async function acted(action: FunnelRowAction, loaded: FunnelCounts): Promise<void> {
    const before = fresh ?? loaded;
    let after: FunnelCounts | null = null;
    try {
      after = await callApi((token) => getFunnelCounts(token, side, partyId));
      setFresh(after);
    } catch {
      after = null;
    }
    const move = describeMove({
      side,
      before,
      after,
      moves: action.moves,
      actionLabel: action.label,
    });
    const parts = [`${action.label} — done.`];
    parts.push(
      after
        ? `This side: ${move.here ?? 'no change'}.`
        : 'The counts could not be refreshed — reload to see them.',
    );
    if (move.there) parts.push(`Other side: ${move.there}.`);
    setStatus(parts.join(' '));
    setOpenId(null);
    // Open the card it went to, and show its rows afresh.
    if (move.destination && after?.stages.some((s) => s.key === move.destination && s.tracked)) {
      setStage(move.destination);
      setPage(1);
    }
    setRowsKey((k) => k + 1);
  }

  const loadedCounts = counts.state.status === 'success' ? counts.state.data : null;
  const shown = fresh ?? loadedCounts;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <PageHeader
        title={side === 'buyers' ? 'Buyer funnels' : 'Seller funnels'}
        subtitle={
          shown?.party
            ? `One ${word}'s funnel. Tap a stage to see his rows.`
            : `Every ${word} in your scope. Tap a stage to see its rows.`
        }
      />
      <PartySearch
        side={side}
        selectedName={shown?.party?.firm ?? (partyId ? `this ${word}` : null)}
        onPick={(party) => navigate(`${basePath}/${party.id}`)}
        onClear={() => navigate(basePath)}
      />
      {status && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-md border border-brand-200 bg-brand-50 p-3 text-sm break-words text-slate-800"
        >
          {status}
        </p>
      )}
      <AsyncBoundary state={counts.state} onRetry={counts.retry}>
        {(loaded) => {
          const current = fresh ?? loaded;
          return (
            <>
              <StageCards
                stages={current.stages}
                selected={stage}
                partyPicked={!!current.partyId}
                partyWord={word}
                onSelect={choose}
              />
              {stage && (
                <section aria-label="Rows" className="flex min-w-0 flex-col gap-3">
                  <AsyncBoundary
                    state={rows.state}
                    onRetry={rows.retry}
                    emptyMessage="Nothing at this stage."
                  >
                    {(data) =>
                      data === null || data.rows.length === 0 ? (
                        <p className="text-sm text-slate-500">Nothing at this stage.</p>
                      ) : (
                        <>
                          <h2 className="text-base font-semibold text-slate-900">
                            {data.stage.label} · {data.count}
                            {data.late > 0 && (
                              <span className="ml-2 text-danger-600">{data.late} late</span>
                            )}
                          </h2>
                          <RowList
                            rows={data.rows.map((row) => ({
                              id: row.rowId,
                              late: row.late,
                              model: modelFromRow(row, side),
                            }))}
                            openId={openId}
                            onToggle={(id) => setOpenId((c) => (c === id ? null : id))}
                            renderPopup={(entry) => (
                              <RowPopup
                                model={entry.model}
                                onClose={() => setOpenId(null)}
                                onActed={(action) => acted(action, loaded)}
                              />
                            )}
                          />
                          <Pager
                            page={data.page}
                            pageSize={data.pageSize}
                            count={data.count}
                            onPage={setPage}
                          />
                        </>
                      )
                    }
                  </AsyncBoundary>
                </section>
              )}
            </>
          );
        }}
      </AsyncBoundary>
    </div>
  );
}
