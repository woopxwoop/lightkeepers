/**
 * For something opened inside a page: it takes the focus, and Escape closes it
 * instead of the whole app. The first Escape in a search only clears it.
 */
export const dismiss = (close: () => void) => (node: HTMLElement) => {
  node.querySelector<HTMLElement>("input, button:enabled")?.focus();
  return escape(close)(node);
};

/** The same, leaving the focus where it is. */
export const escape = (close: () => void) => (node: HTMLElement) => {
  const heard = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !node.checkVisibility()) return;
    const { target } = event;
    if (target instanceof HTMLInputElement && target.value) return;
    event.stopPropagation();
    if (!event.repeat) close();
  };
  // On the document, since a button that turns off drops the focus.
  document.addEventListener("keydown", heard, true);
  return () => document.removeEventListener("keydown", heard, true);
};
