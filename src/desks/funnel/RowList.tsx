import type { ReactNode } from 'react';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { DUE_KIND_LABEL, dueText, tagText } from './format';
import type { PopupModel } from './popupModel';

export interface RowEntry {
  id: string;
  late: boolean;
  /** The one-line reading of the row, before it is opened. */
  model: PopupModel;
}

/**
 * The rows of one stage as stacked cards (a table would scroll sideways on a phone). Tapping a
 * row opens its popup IN the flow directly under it; only one is open at a time, and `renderPopup`
 * is called for that row alone.
 */
export function RowList({
  rows,
  openId,
  onToggle,
  renderPopup,
}: {
  rows: RowEntry[];
  openId: string | null;
  onToggle: (id: string) => void;
  renderPopup: (entry: RowEntry) => ReactNode;
}) {
  return (
    <ul className="flex min-w-0 flex-col gap-2">
      {rows.map((entry) => {
        const open = openId === entry.id;
        const { model } = entry;
        return (
          <li key={entry.id} className="min-w-0">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onToggle(entry.id)}
              className={`flex min-h-11 w-full min-w-0 flex-col items-start gap-1 rounded-lg border p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
                open
                  ? 'border-brand-500 bg-brand-50'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <span className="text-sm font-semibold break-words text-slate-900">
                {model.title}
              </span>
              <span className="text-sm break-words text-slate-600">{model.subtitle ?? ''}</span>
              <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                {model.items.find((i) => i.label === 'Boxes') && (
                  <span className="text-sm break-words text-slate-700">
                    {model.items.find((i) => i.label === 'Boxes')!.value}
                  </span>
                )}
                {model.due && (
                  <span
                    className={`text-sm break-words ${model.due.late ? 'font-semibold text-danger-600' : 'text-slate-600'}`}
                  >
                    {DUE_KIND_LABEL[model.due.kind] ?? model.due.kind}: {dueText(model.due)}
                  </span>
                )}
                {model.tags.slice(0, 2).map((tag) => (
                  <Badge key={tag} variant="chip">
                    {tagText(tag)}
                  </Badge>
                ))}
              </span>
            </button>
            {open && renderPopup(entry)}
          </li>
        );
      })}
    </ul>
  );
}

export function Pager({
  page,
  pageSize,
  count,
  onPage,
}: {
  page: number;
  pageSize: number;
  count: number;
  onPage: (page: number) => void;
}) {
  const last = Math.max(1, Math.ceil(count / pageSize));
  if (last <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-slate-600">
        Page {page} of {last} · {count} rows
      </p>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          className="min-h-11"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          className="min-h-11"
          disabled={page >= last}
          onClick={() => onPage(page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}
