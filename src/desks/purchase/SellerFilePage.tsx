import { SellerDetailsCard } from '../../components/seller/SellerDetailsCard';
import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FiArrowLeft, FiPlus } from 'react-icons/fi';
import {
  getSellerFile,
  type SellerCatalogueItem,
  type SellerFileDto,
  type SellerOpenDemandItem,
} from '../../api/purchase';
import { AsyncBoundary } from '../../components/AsyncBoundary';
import { useAsyncData } from '../../lib/useAsyncData';
import { useAuth } from '../../auth/AuthContext';
import { Card } from '../../components/ui/Card';
import { Table, Th, Td } from '../../components/ui/Table';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DevNote } from '../../components/dev/DevNote';
import { SellerFunnel } from './SellerFunnel';
import { RaiseQuoteForm } from './RaiseQuoteForm';
import { SellerDealershipsCard } from './SellerDealershipsCard';
import { CatalogueCompanyGroup } from './CatalogueProductRow';
import { formatDate } from '../../lib/dates';
import { FunnelLink } from '../funnel/FunnelLink';

export function SellerFilePage() {
  const { id } = useParams<{ id: string }>();
  const { callApi } = useAuth();
  const navigate = useNavigate();
  const loader = useCallback(() => callApi((token) => getSellerFile(token, id!)), [callApi, id]);
  const { state, retry, refresh } = useAsyncData(loader, () => false, [loader]);
  // Bumped when something on this page changes the seller's funnel (a quote raised for him).
  const [funnelRefresh, setFunnelRefresh] = useState(0);

  return (
    <div className="flex flex-col gap-6">
      <Button variant="ghost" icon={<FiArrowLeft />} onClick={() => navigate('/purchase/sellers')}>
        Sellers
      </Button>
      <DevNote screen="purchase_seller_file" />
      <AsyncBoundary state={state} onRetry={retry}>
        {(file: SellerFileDto) => (
          <div className="flex flex-col gap-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{file.firm}</h2>
              <p className="text-sm text-slate-500">
                {file.ownerName} · <span className="font-mono">{file.gstin}</span> · licence{' '}
                <span className="font-mono">{file.licenceNo}</span> · since {formatDate(file.since)}
              </p>
              <div className="mt-2">
                <FunnelLink to={`/purchase/funnels/${id}`}>Open his funnel</FunnelLink>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
              <Kpi label="Trust tier" value={file.trustTier} />
              <Kpi label="Supplies" value={String(file.suppliesCompleted)} />
              <Kpi label="Grace left" value={String(file.scorecard.graceRemaining)} />
              <Kpi label="Strikes" value={String(file.scorecard.strikeCount)} />
              <Kpi label="Requoted" value={String(file.scorecard.requoteTotal)} />
            </div>

            {/* BR-275's own metrics, read for this one seller. */}
            <Card title="Performance">
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <Kpi
                  label="Answer rate"
                  value={
                    file.performance.answerRatePct === null
                      ? '—'
                      : `${file.performance.answerRatePct}%`
                  }
                />
                <Kpi
                  label="Same-day dispatch"
                  value={
                    file.performance.sameDayDispatchPct === null
                      ? '—'
                      : `${file.performance.sameDayDispatchPct}%`
                  }
                />
                <Kpi
                  label="Rejection rate"
                  value={
                    file.performance.rejectionRatePct === null
                      ? '—'
                      : `${file.performance.rejectionRatePct}%`
                  }
                />
                <Kpi
                  label="Debits recovered"
                  value={`${file.performance.debitsRecoveredCount} of ${file.performance.debitsRaisedCount}`}
                />
              </div>
            </Card>

            <div className="grid gap-6 md:grid-cols-[1fr_320px]">
              <div className="flex flex-col gap-6">
                <SellerFunnel sellerId={id!} refreshKey={funnelRefresh} />

                <Card
                  title="What he sells"
                  actions={
                    <Button
                      size="sm"
                      icon={<FiPlus />}
                      onClick={() => navigate(`/purchase/sellers/${id}/catalogue/new`)}
                    >
                      Add a product he carries
                    </Button>
                  }
                >
                  <p className="mb-3 text-sm text-slate-500">
                    Every product of the companies he deals in, plus anything added by hand — no
                    rate, no territory, never on the buyer board on its own.
                  </p>
                  {file.catalogue.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      Nothing recorded. Tick the companies he deals in, or add a product he carries.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-3">
                      {(() => {
                        const groups = groupByCompany(file.catalogue);
                        return groups.map(([manufacturerName, entries]) => (
                          <CatalogueCompanyGroup
                            key={manufacturerName}
                            name={manufacturerName}
                            items={entries}
                            // One company: nothing to fold away, so show its products at once.
                            defaultOpen={groups.length === 1}
                            sellerCounterpartyId={file.counterpartyId}
                            onListed={refresh}
                            onMoreOptions={(productId) =>
                              navigate(`/purchase/sellers/${id}/listing/new?productId=${productId}`)
                            }
                          />
                        ));
                      })()}
                    </div>
                  )}
                </Card>

                <Card
                  title="On the board"
                  actions={
                    <Button
                      size="sm"
                      icon={<FiPlus />}
                      onClick={() => navigate(`/purchase/sellers/${id}/listing/new`)}
                    >
                      Enter a listing
                    </Button>
                  }
                >
                  {file.listings.length === 0 ? (
                    <p className="text-sm text-slate-500">Nothing of his is on the board.</p>
                  ) : (
                    <Table>
                      <thead>
                        <tr>
                          <Th>Product</Th>
                          <Th>Pack</Th>
                          <Th numeric>Rate</Th>
                          <Th>Scope</Th>
                          <Th>Origin</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {file.listings.map((l) => (
                          <tr key={l.lineId}>
                            <Td>
                              <div className="font-medium">{l.brand}</div>
                              <div className="text-xs text-slate-500">{l.technical}</div>
                            </Td>
                            <Td>{l.packLabel}</Td>
                            <Td numeric>₹{(l.ratePaise / 100).toFixed(2)}</Td>
                            <Td className="text-xs text-slate-500">{l.scopeType}</Td>
                            <Td>
                              {l.deskEntered ? (
                                <div>
                                  <Badge tone="neutral">Desk entered it</Badge>
                                  {l.callNote && (
                                    <p className="mt-1 max-w-xs text-xs italic text-slate-500">
                                      “{l.callNote}”
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <Badge tone="neutral">Seller listed it</Badge>
                              )}
                            </Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </Card>

                {file.openDemand.length > 0 && (
                  <Card title="Open demand he could serve">
                    <p className="mb-3 text-sm text-slate-500">
                      Asks on a product already in his catalogue that he hasn&apos;t quoted yet.
                    </p>
                    <Table>
                      <thead>
                        <tr>
                          <Th>Ask</Th>
                          <Th numeric>Boxes</Th>
                          <Th numeric>Open</Th>
                          <Th />
                        </tr>
                      </thead>
                      <tbody>
                        {file.openDemand.map((d) => (
                          <OpenDemandRow
                            key={d.askId}
                            demand={d}
                            sellerId={file.sellerId}
                            sellerCounterpartyId={file.counterpartyId}
                            sellerFirm={file.firm}
                            onQuoted={() => {
                              retry();
                              setFunnelRefresh((n) => n + 1);
                            }}
                          />
                        ))}
                      </tbody>
                    </Table>
                  </Card>
                )}

                {(file.openDebits.length > 0 || file.openReturnNotes.length > 0) && (
                  <Card title="Owed back">
                    {file.openDebits.length > 0 && (
                      <Table className="mb-4">
                        <thead>
                          <tr>
                            <Th>Reason</Th>
                            <Th numeric>Amount</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {file.openDebits.map((d) => (
                            <tr key={d.debitId}>
                              <Td>{d.reason}</Td>
                              <Td numeric>₹{(d.amountPaise / 100).toFixed(2)}</Td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    )}
                    {file.openReturnNotes.length > 0 && (
                      <Table>
                        <thead>
                          <tr>
                            <Th>Return note</Th>
                            <Th numeric>Cases</Th>
                            <Th>Age</Th>
                            <Th>Due</Th>
                          </tr>
                        </thead>
                        <tbody>
                          {file.openReturnNotes.map((r) => (
                            <tr key={r.returnNoteId}>
                              <Td className="font-mono text-xs">{r.returnNoteId.slice(-6)}</Td>
                              <Td numeric>{r.cases}</Td>
                              <Td>
                                {r.overdue ? (
                                  <Badge tone="bad">{r.daysOld}d of 30</Badge>
                                ) : (
                                  <Badge tone="warn">{r.daysOld}d of 30</Badge>
                                )}
                              </Td>
                              <Td>{formatDate(r.dueDate)}</Td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    )}
                  </Card>
                )}
              </div>

              <div className="flex flex-col gap-6">
                {/* Phase 4 — details, Assigned to and Edit. */}
                <SellerDetailsCard sellerId={file.sellerId} />
                <Card title="Area">
                  <div className="flex flex-wrap gap-1">
                    {file.area.map((a) => (
                      <span
                        key={a.tehsilId}
                        className="rounded border border-slate-300 px-2 py-0.5 text-xs"
                      >
                        {a.name}
                      </span>
                    ))}
                  </div>
                </Card>
                <Card title="Contact">
                  <dl className="flex flex-col gap-2 text-sm">
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Mobile</dt>
                      <dd className="font-mono">{file.mobile}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-slate-500">Dispatch cut-off</dt>
                      <dd>{file.dispatchCutoffTime}</dd>
                    </div>
                  </dl>
                </Card>
                {file.references.length > 0 && (
                  <Card title="References">
                    <ul className="flex flex-col gap-3 text-sm">
                      {file.references.map((r, i) => (
                        <li key={i}>
                          <strong>{r.firm}</strong>
                          <p className="text-slate-500">“{r.whatTheySaid}”</p>
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
                <SellerDealershipsCard
                  sellerId={id!}
                  dealerships={file.dealerships}
                  onSaved={() => {
                    retry();
                    setFunnelRefresh((n) => n + 1);
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </AsyncBoundary>
    </div>
  );
}

/** An ask he could serve, with the quote form opening under it — raised on his behalf, on a call. */
function OpenDemandRow({
  demand,
  sellerId,
  sellerCounterpartyId,
  sellerFirm,
  onQuoted,
}: {
  demand: SellerOpenDemandItem;
  sellerId: string;
  sellerCounterpartyId: string;
  sellerFirm: string;
  onQuoted: () => void;
}) {
  const [quoting, setQuoting] = useState(false);
  return (
    <>
      <tr>
        <Td>
          {demand.brand} · {demand.technical}
        </Td>
        <Td numeric>{demand.qty}</Td>
        <Td numeric>
          {demand.ageHours >= 24 ? `${Math.floor(demand.ageHours / 24)}d` : `${demand.ageHours}h`}
        </Td>
        <Td>
          <div className="flex justify-end">
            <Button size="sm" variant="secondary" onClick={() => setQuoting((v) => !v)}>
              {quoting ? 'Cancel' : 'Quote for him'}
            </Button>
          </div>
        </Td>
      </tr>
      {quoting && (
        <tr>
          <Td colSpan={4}>
            <RaiseQuoteForm
              askId={demand.askId}
              skuId={demand.skuId}
              productId={demand.productId}
              sellerId={sellerId}
              sellerCounterpartyId={sellerCounterpartyId}
              sellerFirm={sellerFirm}
              onDone={() => {
                setQuoting(false);
                onQuoted();
              }}
            />
          </Td>
        </tr>
      )}
    </>
  );
}

/** The catalogue read is flat (one entry per product); grouping by company
 * is purely a display concern, so it's done here rather than on the server. */
function groupByCompany(entries: SellerCatalogueItem[]): Array<[string, SellerCatalogueItem[]]> {
  const byCompany = new Map<string, SellerCatalogueItem[]>();
  for (const entry of entries) {
    const key = entry.manufacturerName;
    if (!byCompany.has(key)) byCompany.set(key, []);
    byCompany.get(key)!.push(entry);
  }
  return [...byCompany.entries()];
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-3">
      <div className="text-xl font-semibold text-slate-900">{value}</div>
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
    </div>
  );
}
