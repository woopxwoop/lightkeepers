<script module lang="ts">
  /**
   * Open modals, oldest first. Independent overlays (the patch notes and a
   * sync conflict) can be open at once. Each gets a stacking layer when it
   * opens; that one number is both its z-index and its keyboard priority, so
   * the dialog drawn on top is always the one taking Escape and Tab.
   * `nested` overlays sit in a higher band than plain ones: a sync conflict
   * arriving while a nested Configure dialog is open opens *under* it.
   */
  type OpenModal = { token: symbol; layer: number };
  const openModals: OpenModal[] = [];

  const BASE_LAYER = 120;
  const NESTED_LAYER = 140;

  function stackLayer(nested: boolean): number {
    return (nested ? NESTED_LAYER : BASE_LAYER) + openModals.length + 1;
  }

  /** The visually topmost open modal; ties go to the newer one. */
  function topModal(): symbol | undefined {
    let top: OpenModal | undefined;
    for (const entry of openModals) {
      if (!top || entry.layer >= top.layer) top = entry;
    }
    return top?.token;
  }
</script>

<script lang="ts">
  /**
   * Modal shell — backdrop, centered dialog panel, head row with close button.
   * Owns scroll lock, initial focus, Escape, the Back button (ADR-0020), tab
   * trap, and focus restore.
   * Size comes from `size` ("dialog" | "sheet" | "bottom": a phone sheet
   * docked to the bottom edge, ADR-0014 | "side": the nav drawer docked to
   * the right edge | "media": a wide dialog filled to its edges, whose close
   * button floats over the picture on top, ADR-0047); chrome is fixed and
   * per-modal chrome overrides are not supported. `nested` stacks above.
   */
  import type { Snippet } from "svelte";
  import { tick } from "svelte";
  import { afterNavigate } from "$app/navigation";
  import { fade, scale } from "svelte/transition";
  import { cubicOut, quartOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { trapTabKey } from "#lib/ui/focus-trap.js";
  import { acquireBodyScrollLock } from "#lib/ui/body-scroll-lock.js";
  import { modalHistory } from "#lib/ui/modal-history-client.js";
  import IconX from "#lib/ui/icons/IconX.svelte";

  let {
    open,
    onclose,
    label,
    labelledby,
    closeOnNavigate = false,
    size = "dialog",
    initialFocus,
    nested = false,
    suspendKeys = false,
    closeDisabled = false,
    openInUrl = false,
    head,
    children,
  }: {
    open: boolean;
    onclose: () => void;
    label?: string;
    labelledby?: string;
    closeOnNavigate?: boolean;
    size?: "dialog" | "sheet" | "bottom" | "side" | "media";
    /** Selector inside the panel to focus on open; default: the close button. */
    initialFocus?: string;
    /** Stacked above another overlay: take keys in the capture phase and stop them there. */
    nested?: boolean;
    /** A further overlay above this one owns the keyboard. */
    suspendKeys?: boolean;
    /** Disables the close button and backdrop and ignores Escape; the Tab trap keeps working. */
    closeDisabled?: boolean;
    /** Opening already added a history entry (`?item=`), so Back closes it as is. */
    openInUrl?: boolean;
    head?: Snippet;
    children: Snippet;
  } = $props();

  let panelEl: HTMLDivElement | null = $state(null);
  let closeEl: HTMLButtonElement | null = $state(null);
  const motion = $derived(prefersReducedMotion.current ? 0 : undefined);
  let closedByNavigate = false;

  /** Docked sizes slide the whole panel in from / out past their edge. */
  const docked = $derived(size === "bottom" || size === "side");
  /** The full-height drawer covers more ground, so it moves more slowly. */
  const slideMs = $derived(size === "side" ? 400 : 240);

  function panelTransition(node: Element) {
    if (size === "media") {
      return {
        duration: motion ?? 420,
        easing: quartOut,
        css: (t: number, u: number) =>
          `opacity: ${Math.min(1, t * 1.2)}; transform: translateY(${u * 10}px) scale(${1 - u * 0.04})`,
      };
    }
    if (!docked) {
      return scale(node, { duration: motion ?? 200, start: 0.98 });
    }
    const axis = size === "side" ? "X" : "Y";
    // Reversed on close, so cubicOut in becomes an accelerating slide out.
    return {
      duration: motion ?? slideMs,
      easing: cubicOut,
      css: (t: number) => `transform: translate${axis}(${(1 - t) * 100}%)`,
    };
  }
  /** z-index from `stackLayer` at open; also decides who owns the keyboard. */
  let layer = $state(BASE_LAYER);

  afterNavigate(({ shallow, type, to }) => {
    const href = to?.url.href ?? location.href;
    if (shallow && type === "goto") modalHistory?.onAddressChange(href);
    else modalHistory?.onNavigate(href, type === "popstate");

    if (!closeOnNavigate) return;
    if (type === "enter") return;
    if (shallow && type === "goto") return;
    if (!open) return;
    closedByNavigate = true;
    onclose();
  });

  $effect(() => {
    if (!open) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const releaseScrollLock = acquireBodyScrollLock();
    const capture = nested;
    const token = Symbol("modal");
    layer = stackLayer(capture);
    openModals.push({ token, layer });
    const releaseBack = openInUrl
      ? undefined
      : modalHistory?.opened({
          close: () => onclose(),
          layer,
          locked: () => closeDisabled,
        });
    let active = true;
    void tick().then(() => {
      // Opened beneath another dialog: leave focus with the one on top.
      if (!active || !open || topModal() !== token) return;
      const target = initialFocus
        ? panelEl?.querySelector<HTMLElement>(initialFocus)
        : closeEl;
      target?.focus();
    });
    function onKey(e: KeyboardEvent) {
      if (suspendKeys || topModal() !== token) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (capture) e.stopImmediatePropagation();
        if (!closeDisabled) onclose();
        return;
      }
      if (panelEl) trapTabKey(e, panelEl);
    }
    window.addEventListener("keydown", onKey, capture);
    return () => {
      active = false;
      openModals.splice(
        openModals.findIndex((entry) => entry.token === token),
        1,
      );
      releaseScrollLock();
      releaseBack?.();
      window.removeEventListener("keydown", onKey, capture);
      const skipFocus = closedByNavigate;
      closedByNavigate = false;
      if (previous?.isConnected && !skipFocus) previous.focus();
    };
  });
</script>

{#if open}
  <div class="modal-root {size}" style:z-index={layer}>
    <button
      type="button"
      class="modal-backdrop"
      tabindex="-1"
      aria-label="Close"
      disabled={closeDisabled}
      onclick={onclose}
      transition:fade|global={{
        duration: motion ?? (docked ? slideMs : 160),
      }}
    ></button>
    <div
      class="modal-panel"
      bind:this={panelEl}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      aria-labelledby={labelledby}
      tabindex="-1"
      transition:panelTransition|global
    >
      <div class="modal-head">
        {@render head?.()}
        <button
          type="button"
          class="modal-close"
          bind:this={closeEl}
          disabled={closeDisabled}
          onclick={onclose}
          aria-label="Close"
        >
          <IconX size={18} />
        </button>
      </div>
      <div class="modal-body">
        {@render children()}
      </div>
    </div>
  </div>
{/if}

<style>
  .modal-root {
    position: fixed;
    inset: 0;
    /* z-index is set inline from `stackLayer` (keyboard uses the same number). */
    display: grid;
    place-items: center;
    padding: clamp(0.75rem, 2vw, 1.25rem);
    pointer-events: none;
  }

  .modal-backdrop {
    position: absolute;
    inset: 0;
    border: none;
    padding: 0;
    margin: 0;
    cursor: pointer;
    background: color-mix(in oklab, black 62%, transparent);
    backdrop-filter: blur(4px);
    pointer-events: auto;
  }

  .modal-panel {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 1rem 1.1rem 1.1rem;
    border-radius: var(--radius-lg);
    border: var(--border-width) solid
      color-mix(in srgb, var(--foreground-color) 14%, transparent);
    /* Page base: modal content (pick tiles, itinerary cards) is
       built on it and uses --background-mid for its own raised surfaces. */
    background: var(--background-color);
    box-shadow: 0 22px 56px color-mix(in oklab, black 50%, transparent);
    pointer-events: auto;
  }

  /* Child combinator: a nested modal can render inside another modal's panel,
     and a descendant selector would let the outer root's size apply to it. */
  .modal-root.dialog > .modal-panel {
    width: min(32rem, 100%);
    height: auto;
    max-height: min(40rem, calc(100vh - 2rem));
  }

  .modal-root.media > .modal-panel {
    width: min(40rem, 100%);
    max-height: calc(100dvh - 2rem);
    gap: 0;
    padding: 0;
    overflow: hidden;
  }

  .modal-root.media > .modal-panel > .modal-head {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    z-index: 1;
  }

  .modal-root.media > .modal-panel > .modal-head > .modal-close {
    width: 2.125rem;
    height: 2.125rem;
    border-radius: var(--radius-pill);
    /* Over a moving picture, so it brings its own ground. */
    background: color-mix(in srgb, var(--background-color) 72%, transparent);
    color: var(--foreground-color);
  }

  .modal-root.media > .modal-panel > .modal-head > .modal-close:hover {
    background: var(--background-mid);
  }

  .modal-root.media > .modal-panel > .modal-body {
    gap: 0;
    margin: 0;
    padding: 0;
  }

  .modal-root.sheet > .modal-panel {
    width: min(90vw, 72rem);
    height: min(88vh, 56rem);
  }

  .modal-root.bottom {
    place-items: end center;
    padding: 0;
  }

  .modal-root.bottom > .modal-panel {
    width: min(100%, 56rem);
    max-height: min(75vh, 40rem);
    border-bottom: 0;
    border-radius: var(--radius-lg) var(--radius-lg) 0 0;
    padding-bottom: calc(1.1rem + env(safe-area-inset-bottom));
  }

  .modal-root.side {
    place-items: stretch end;
    padding: 0;
    /* Not `hidden`: focusing the close button while the panel is off-screen
       would scroll it into view and skip the slide. */
    overflow: clip;
  }

  .modal-root.side > .modal-panel {
    width: min(20rem, 88vw);
    height: 100%;
    border-width: 0 0 0 var(--border-width);
    border-radius: 0;
    padding-bottom: calc(0.75rem + env(safe-area-inset-bottom));
  }

  .modal-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-shrink: 0;
  }

  .modal-close {
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    padding: 0;
    border: none;
    border-radius: var(--radius-md);
    background: transparent;
    color: var(--foreground-mid);
    cursor: pointer;
    flex-shrink: 0;
  }

  .modal-close :global(svg) {
    width: 18px;
    height: 18px;
  }

  .modal-close:hover:not(:disabled) {
    color: var(--foreground-color);
    background: var(--surface-quiet);
  }

  /* closeDisabled (e.g. a sync choice in flight): visibly inert, no pointer. */
  .modal-close:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .modal-backdrop:disabled {
    cursor: default;
  }

  .modal-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    /* Scrolling clips at the edge; leave room for a --focus-ring there. */
    margin: -3px;
    padding: 3px;
  }
</style>
