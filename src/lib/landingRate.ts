/**
 * Funnel Phase 7 — the landing rate of an ex-works quote, worked out the way the server works it out
 * (trifidserverapp `shared/pricing.ts`, `landingRatePaise`), so what the desk sees before saving is
 * what is saved:
 *
 *   landing = ex + round(cost of landing one box ÷ base units per box)
 *
 * All figures are whole paise per base unit, except the cost, which is paise per box. The server
 * works it out again and is the one that counts; this is only the preview.
 */
export function landingRatePaise(
  exRatePaise: number,
  colPerBoxPaise: number,
  baseUnitsPerBox: number,
): number {
  return exRatePaise + Math.round(colPerBoxPaise / baseUnitsPerBox);
}

/** Rupees typed into a field → whole paise; null when it is empty or not a number. */
export function rupeesToPaise(text: string): number | null {
  if (text.trim() === '') return null;
  const value = Math.round(Number(text) * 100);
  return Number.isFinite(value) ? value : null;
}
