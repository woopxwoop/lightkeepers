/**
 * Makes the browser's Back button close the top modal instead of leaving the
 * page (ADR-0020).
 *
 * Keeps one throwaway history entry per open modal. Entries aren't tied to a
 * particular modal: they only have to match how many are open, so one sheet
 * closing as another opens (nav drawer → farming sheet) reuses the entry.
 * When the counts differ, {@link sync} pushes or pops the difference.
 *
 * Pure logic; the browser and router are behind {@link HistoryPort} (the real
 * one is in `modal-history-client.ts`).
 */

export interface HistoryPort {
  /** Add an entry for the current page, marked with `depth`. */
  push(depth: number): void;
  /** Mark the current entry with `depth` (the router drops marks on replace). */
  mark(depth: number): void;
  /** Mark on the current entry; 0 for an ordinary page entry. */
  depth(): number;
  back(count: number): void;
  href(): string;
  /** Put `href` on the current entry without navigating. */
  setAddress(href: string): void;
  /** Whether the router is loading another page. */
  navigating(): boolean;
  defer(run: () => void, ms: number): void;
}

export interface ModalEntry {
  close: () => void;
  /** Stacking layer; Back closes the highest. */
  layer: number;
  /** A choice is in flight: Back leaves the modal open. */
  locked: () => boolean;
}

/** How long a tapped link may take to start its navigation. */
const LINK_GRACE_MS = 500;

export function createModalHistory(port: HistoryPort) {
  const open: ModalEntry[] = [];
  /** Modal entries between the page's own entry and the current one. */
  let entries = 0;
  /** Waiting for the browser to finish a `back()` we asked for. */
  let popping = false;
  /** A link was tapped: let it navigate before touching history. */
  let leaving = false;
  let scheduled = false;
  /** Address of the page's own entry, and the one it should show now. */
  let baseHref = "";
  let address = "";

  function schedule(): void {
    if (scheduled) return;
    scheduled = true;
    // A task, not a microtask: when one modal closes and another opens in the
    // same update, the second takes over the first one's entry.
    port.defer(() => {
      scheduled = false;
      sync();
    }, 0);
  }

  function sync(): void {
    if (popping || leaving) return;
    if (open.length > entries) {
      if (entries === 0) baseHref = port.href();
      address = port.href();
      while (entries < open.length) port.push(++entries);
    } else if (open.length < entries) {
      address = port.href();
      popping = true;
      port.back(entries - open.length);
    }
  }

  /** Filters may have changed the address while a modal covered the page. */
  function carryAddress(): void {
    // Any other address means the jump went past this page's entry.
    if (entries === 0 && port.href() !== baseHref) return;
    if (port.href() !== address) port.setAddress(address);
  }

  function closeTop(count: number): void {
    const topFirst = open
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => b.entry.layer - a.entry.layer || b.index - a.index)
      .slice(0, count);
    for (const { entry } of topFirst) {
      if (entry.locked()) return;
      entry.close();
    }
  }

  return {
    /** Register an open modal; call the result when it closes. */
    opened(entry: ModalEntry): () => void {
      open.push(entry);
      // Now, not scheduled: a Back (or reload) that lands between the modal
      // showing and its entry existing would leave the page.
      if (open.length > entries) sync();
      return () => {
        const at = open.indexOf(entry);
        if (at === -1) return;
        open.splice(at, 1);
        schedule();
      };
    },

    /** The browser moved to another entry. */
    onPop(): void {
      const before = entries;
      entries = port.depth();
      if (entries < before) carryAddress();
      if (popping) popping = false;
      else closeTop(before - entries);
      // Also re-adds the entry of a modal that stayed open, and steps off a
      // leftover entry reached with Back or Forward.
      schedule();
    },

    /** A link was tapped while a modal was open. */
    onLink(): void {
      if (open.length === 0) return;
      leaving = true;
      const settle = () => {
        if (!leaving) return;
        if (port.navigating()) return port.defer(settle, LINK_GRACE_MS);
        leaving = false;
        schedule();
      };
      port.defer(settle, LINK_GRACE_MS);
    },

    /** The router changed only the address (filters mirrored to the URL). */
    onAddressChange(href: string): void {
      if (port.href() !== href) port.setAddress(href);
      else if (entries > 0) {
        address = href;
        port.mark(entries);
      }
    },

    /** The router finished loading a page. */
    onNavigate(href: string, viaHistory: boolean): void {
      leaving = false;
      if (popping) return;
      // A link to the page we're on replaces the entry instead of adding one.
      if (!viaHistory && entries > 0 && href === address) port.mark(entries);
      else entries = port.depth();
      schedule();
    },
  };
}
