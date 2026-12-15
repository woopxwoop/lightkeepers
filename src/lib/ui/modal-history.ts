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

/** What we write on a history entry. An untouched page entry is depth 0. */
export interface HistoryMark {
  /** Modal entries between the page's own entry and this one. */
  depth: number;
  /**
   * Names one run of modal entries. On the page's own entry: the leftover run
   * just ahead of it.
   */
  run: string;
  /** Page's own entry only: length of that run if another page follows it. */
  beyond: number;
}

export interface HistoryPort {
  /** Add an entry for the current page. */
  push(mark: HistoryMark): void;
  /** Mark the current entry (the router drops marks on replace). */
  mark(mark: HistoryMark): void;
  /** Mark on the current entry. */
  read(): HistoryMark;
  newRun(): string;
  /** Move by `delta` entries; negative is back. */
  go(delta: number): void;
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
  /** The run those entries belong to. */
  let run = "";
  /** Mark on the page's own entry: the leftover run ahead of it, if any. */
  let ahead: HistoryMark | null = null;
  /** Leftover entries we landed on coming Back from the page after them. */
  let arrived = 0;
  /** Waiting for the browser to finish a move we asked for. */
  let moving: "back" | "forward" | null = null;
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
    if (moving || leaving) return;
    if (open.length > entries) {
      if (entries === 0) {
        baseHref = port.href();
        run = port.newRun();
      }
      // Adding an entry drops whatever was ahead.
      arrived = 0;
      address = port.href();
      while (entries < open.length) {
        port.push({ depth: ++entries, run, beyond: 0 });
      }
    } else if (open.length < entries) {
      address = port.href();
      moving = "back";
      port.go(open.length - entries);
    }
  }

  /** Take over the marks of the entry we are on now. */
  function readEntry(): void {
    const mark = port.read();
    entries = mark.depth;
    if (entries > 0) run = mark.run;
    else ahead = mark.run ? mark : null;
  }

  /**
   * Back on the page's own entry: note the run left ahead of it, so Forward
   * can step over it when a page follows and step off it when none does.
   */
  function markAhead(): void {
    ahead = { depth: 0, run, beyond: arrived };
    arrived = 0;
    port.mark(ahead);
  }

  /** Filters may have changed the address while a modal covered the page. */
  function carryAddress(): void {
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
      const before = { entries, run, ahead };
      const move = moving;
      moving = null;
      readEntry();

      if (entries > before.entries && move === null) {
        const known = before.entries === 0 && before.ahead?.run === run;
        if (known && before.ahead!.beyond >= entries && open.length === 0) {
          moving = "forward";
          port.go(before.ahead!.beyond - entries + 1);
          return;
        }
        // From 0 only: a rise within a run is Forward onto a closed modal.
        arrived = known || before.entries > 0 ? 0 : entries;
      } else if (entries < before.entries && move !== "forward") {
        // Any other address means the jump went past this page's entry.
        const samePage =
          move === "back" || entries > 0 || port.href() === baseHref;
        if (samePage) {
          if (entries === 0) {
            run = before.run;
            markAhead();
          }
          carryAddress();
        }
      }
      if (move === null && entries < before.entries) {
        closeTop(before.entries - entries);
      }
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
        port.mark({ depth: entries, run, beyond: 0 });
      } else if (ahead) port.mark(ahead);
    },

    /** The router finished loading a page. */
    onNavigate(href: string, viaHistory: boolean): void {
      leaving = false;
      if (moving) return;
      // A link to the page we're on replaces the entry instead of adding one.
      if (!viaHistory && entries > 0 && href === address) {
        port.mark({ depth: entries, run, beyond: 0 });
      } else readEntry();
      schedule();
    },
  };
}
