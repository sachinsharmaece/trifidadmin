import type { FunnelRowAction } from '../../api/funnel';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ActionPanel } from './ActionPanel';
import { DUE_KIND_LABEL, dueText, tagText } from './format';
import type { PopupModel } from './popupModel';

/**
 * The popup under a tapped row. It sits IN the page flow, directly under its row — no overlay, no
 * dialog, and the page opens only one at a time. Top to bottom: the shared header, the stage's own
 * block, then the actions.
 */
export function RowPopup({
  model,
  onClose,
  onActed,
}: {
  model: PopupModel;
  onClose: () => void;
  onActed: (action: FunnelRowAction) => Promise<void>;
}) {
  return (
    <section
      aria-label={`Details of ${model.title}`}
      className="mt-2 flex min-w-0 flex-col gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:p-4"
    >
      <dl className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        {model.items.map((item) => (
          <div key={item.label} className="min-w-0">
            <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              {item.label}
            </dt>
            <dd className="text-sm break-words text-slate-900">{item.value}</dd>
          </div>
        ))}
      </dl>

      {(model.tags.length > 0 || model.due || model.detail) && (
        <div className="flex min-w-0 flex-col gap-2 border-t border-slate-200 pt-3">
          {model.tags.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {model.tags.map((tag) => (
                <Badge key={tag} variant="chip">
                  {tagText(tag)}
                </Badge>
              ))}
            </div>
          )}
          {model.due && (
            <p
              className={`text-sm break-words ${model.due.late ? 'font-semibold text-danger-600' : 'text-slate-700'}`}
            >
              {DUE_KIND_LABEL[model.due.kind] ?? model.due.kind}: {dueText(model.due)}
            </p>
          )}
          {model.detail && <p className="text-sm break-words text-slate-700">{model.detail}</p>}
        </div>
      )}

      <div className="border-t border-slate-200 pt-3">
        <ActionPanel model={model} onActed={onActed} />
      </div>

      <div>
        <Button variant="ghost" className="min-h-11" onClick={onClose}>
          Close
        </Button>
      </div>
    </section>
  );
}
