import { useEffect, useId, useState } from 'react';
import { searchFunnelParties, type FunnelParty, type FunnelSide } from '../../api/funnel';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';

/**
 * Party search at the top of a funnel: type two letters of a firm's name, tap the one you want.
 * Buyers on the Sales funnel, sellers on the Purchase funnel — the server answers each desk only
 * its own side and only the parties in the caller's scope. A plain 16 px input, so a phone does
 * not zoom when it takes focus.
 */
export function PartySearch({
  side,
  selectedName,
  onPick,
  onClear,
}: {
  side: FunnelSide;
  selectedName: string | null;
  onPick: (party: FunnelParty) => void;
  onClear: () => void;
}) {
  const { callApi } = useAuth();
  const inputId = useId();
  const word = side === 'buyers' ? 'buyer' : 'seller';
  const [text, setText] = useState('');
  const [results, setResults] = useState<FunnelParty[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (text.trim().length < 2) {
      setResults([]);
      setFailed(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      callApi((token) => searchFunnelParties(token, side, text.trim()))
        .then((found) => {
          if (cancelled) return;
          setResults(found);
          setFailed(false);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [text, side, callApi]);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {selectedName && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 text-sm break-words text-slate-700">
            Showing <span className="font-semibold text-slate-900">{selectedName}</span> only.
          </p>
          <Button variant="secondary" className="min-h-11" onClick={onClear}>
            Show all {word}s
          </Button>
        </div>
      )}
      <div className="min-w-0">
        <label htmlFor={inputId} className="mb-1 block text-sm font-medium text-slate-700">
          Find a {word}
        </label>
        <input
          id={inputId}
          type="search"
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={`Type part of the ${word}'s firm name`}
          className="block w-full min-w-0 min-h-11 rounded-md border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus:border-brand-500 focus:outline focus:outline-2 focus:outline-brand-500/30"
        />
      </div>
      {failed && (
        <p role="alert" className="text-sm text-danger-600">
          Could not search just now. Try again.
        </p>
      )}
      {text.trim().length >= 2 && !failed && results.length === 0 && (
        <p className="text-sm text-slate-500">No {word} found with that in his name.</p>
      )}
      {results.length > 0 && (
        <ul className="flex min-w-0 flex-col gap-1" aria-label={`${word}s found`}>
          {results.map((party) => (
            <li key={party.id} className="min-w-0">
              <button
                type="button"
                onClick={() => {
                  setText('');
                  setResults([]);
                  onPick(party);
                }}
                className="flex min-h-11 w-full min-w-0 flex-col items-start rounded-md border border-slate-200 bg-white px-3 py-2 text-left hover:bg-slate-50"
              >
                <span className="text-sm font-medium break-words text-slate-900">{party.firm}</span>
                {party.town && <span className="text-xs text-slate-500">{party.town}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
