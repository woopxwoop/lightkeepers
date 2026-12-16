/**
 * Keyboard control of the Characters grid, as a decision: what a key press
 * asks for, or null when the page should leave the key alone.
 */

export type CharacterListAction =
  | { type: "stop-editing" }
  | { type: "close" }
  /** Move the selection by this many cards. */
  | { type: "step"; by: number };

type KeyPress = Pick<
  KeyboardEvent,
  "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "defaultPrevented"
>;

export function characterListAction(
  press: KeyPress,
  state: {
    editing: boolean;
    /** Whether a character is open in the drawer. */
    open: boolean;
    /** Typing in a field, or a dialog or menu is on top of the page. */
    keysTaken: boolean;
    /** Cards per row, so ↑/↓ move by a whole row. */
    columns: () => number;
  },
): CharacterListAction | null {
  if (press.defaultPrevented || state.keysTaken) return null;
  // Alt+← is the browser's Back; other combinations aren't ours either.
  if (press.altKey || press.ctrlKey || press.metaKey || press.shiftKey) {
    return null;
  }
  if (press.key === "Escape") {
    if (state.editing) return { type: "stop-editing" };
    return state.open ? { type: "close" } : null;
  }
  if (state.editing) return null;
  // With nothing open, only → starts browsing; ↑/↓ keep scrolling the page.
  if (!state.open && press.key !== "ArrowRight") return null;
  switch (press.key) {
    case "ArrowRight":
      return { type: "step", by: 1 };
    case "ArrowLeft":
      return { type: "step", by: -1 };
    case "ArrowDown":
      return { type: "step", by: state.columns() };
    case "ArrowUp":
      return { type: "step", by: -state.columns() };
    default:
      return null;
  }
}
