/**
 * Where a character link goes: the Characters page with that character open
 * in its drawer (ADR-0026). `kitRef` (`T256`, `S10891`) opens the Kit tab at
 * that talent or constellation.
 */
export function characterHref(nameId: string, kitRef?: string | null): string {
  const base = `/characters?c=${encodeURIComponent(nameId)}`;
  return kitRef ? `${base}#kit-${kitRef}` : base;
}
