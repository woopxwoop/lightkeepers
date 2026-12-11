/**
 * "One row, expand on press" lists (weapons and sets on the Builds tab).
 * Collapsed, a list shows what fits on one row; when it doesn't all fit, the
 * last slot becomes a "+N" button, so the button never wraps to a new row.
 */

/** Tiles of `tile` px with `gap` px between them that fit in `width` px. */
export function tilesPerRow(width: number, tile: number, gap: number): number {
  if (!(width > 0) || !(tile > 0)) return 1;
  return Math.max(1, Math.floor((width + gap) / (tile + gap)));
}

export type OneRowLayout = {
  /** Items to render. */
  shown: number;
  /** Items behind the "+N" button (0 when everything shows). */
  hidden: number;
  /** Whether to render the expand / collapse button at all. */
  toggle: boolean;
};

export function oneRowLayout(
  total: number,
  perRow: number,
  expanded: boolean,
): OneRowLayout {
  const fits = total <= perRow;
  if (fits) return { shown: total, hidden: 0, toggle: false };
  if (expanded) return { shown: total, hidden: 0, toggle: true };
  // Keep a slot for the button on the same row.
  const shown = Math.max(1, perRow - 1);
  return { shown, hidden: total - shown, toggle: true };
}
