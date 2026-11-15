export interface StageCardModel {
  key: string;
  label: string;
  tracked: boolean;
  needsParty: boolean;
  note: string | null;
  count: number | null;
  late: number | null;
}

/**
 * One card per stage: its count, and "n late" in red where a clock has run out. Two stages are
 * not counted: one the records cannot tell apart ("Not tracked" — never a made-up 0) and b0,
 * which means something only for one picked buyer ("Pick a buyer first").
 */
export function StageCards({
  stages,
  selected,
  partyPicked,
  partyWord,
  onSelect,
}: {
  stages: StageCardModel[];
  selected: string | null;
  partyPicked: boolean;
  /** "buyer" or "seller", for the "Pick a … first" line. */
  partyWord: string;
  onSelect: (key: string) => void;
}) {
  return (
    <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {stages.map((stage) => {
        const needsPick = stage.needsParty && !partyPicked;
        const blocked = !stage.tracked || needsPick;
        const isSelected = selected === stage.key;
        return (
          <button
            key={stage.key}
            type="button"
            disabled={blocked}
            aria-pressed={isSelected}
            onClick={() => onSelect(stage.key)}
            className={`flex min-h-20 min-w-0 flex-col items-start justify-between gap-1 rounded-lg border p-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 ${
              isSelected
                ? 'border-brand-500 bg-brand-50'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            } ${blocked ? 'cursor-not-allowed bg-slate-50 text-slate-400' : 'text-slate-900'}`}
          >
            <span className="text-sm font-medium break-words">{stage.label}</span>
            {!stage.tracked ? (
              <span className="text-sm break-words text-slate-500">Not tracked</span>
            ) : needsPick ? (
              <span className="text-sm break-words text-slate-500">Pick a {partyWord} first</span>
            ) : (
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-2xl font-semibold">{stage.count ?? '—'}</span>
                {!!stage.late && (
                  <span className="text-sm font-semibold text-danger-600">{stage.late} late</span>
                )}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
