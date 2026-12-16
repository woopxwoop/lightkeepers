<script lang="ts">
  /** A tooltip's full text as a dialog, for touch, keys and long tips. */
  import { onMount } from "svelte";
  import type { Snippet } from "svelte";
  import { acquireBodyScrollLock } from "#lib/ui/body-scroll-lock.js";
  import { modalHistory } from "#lib/ui/modal-history-client.js";
  import IconX from "#lib/ui/icons/IconX.svelte";

  /** Above every ModalSheet, on screen and for the Back button. */
  const LAYER = 210;

  let {
    children,
    label,
    onclose,
  }: {
    children: Snippet;
    /** Accessible name. */
    label: string;
    onclose: () => void;
  } = $props();

  let rootEl: HTMLDivElement | undefined = $state();
  let sheetEl: HTMLDivElement | undefined = $state();

  function getFocusableElements(container: HTMLElement) {
    return Array.from(
      container.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0);
  }

  function focusFirst() {
    const sheet = sheetEl;
    if (!sheet) return;

    const focusableElements = getFocusableElements(sheet);
    (focusableElements[0] ?? sheet).focus();
  }

  function trapFocus(event: KeyboardEvent) {
    const sheet = sheetEl;
    if (!sheet) return;

    const focusableElements = getFocusableElements(sheet);
    if (!focusableElements.length) {
      event.preventDefault();
      sheet.focus();
      return;
    }

    const activeElement = document.activeElement as HTMLElement | null;
    const currentIndex = activeElement
      ? focusableElements.indexOf(activeElement)
      : -1;

    event.preventDefault();
    if (event.shiftKey) {
      focusableElements[
        currentIndex <= 0 ? focusableElements.length - 1 : currentIndex - 1
      ].focus();
      return;
    }

    focusableElements[
      currentIndex === -1 || currentIndex === focusableElements.length - 1
        ? 0
        : currentIndex + 1
    ].focus();
  }

  onMount(() => {
    const root = rootEl;
    // Out of transformed / overflow:hidden ancestors, like the tip itself.
    if (root) document.body.appendChild(root);
    const releaseScrollLock = acquireBodyScrollLock();
    const releaseBack = modalHistory?.opened({
      close: () => onclose(),
      layer: LAYER,
      locked: () => false,
    });
    focusFirst();

    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (target && sheetEl?.contains(target)) return;
      focusFirst();
    };
    // Capture: take Escape before a modal below does, so only this closes.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        onclose();
      } else if (event.key === "Tab") {
        event.stopImmediatePropagation();
        trapFocus(event);
      }
    };
    document.addEventListener("focusin", onFocusIn, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("focusin", onFocusIn, true);
      window.removeEventListener("keydown", onKey, true);
      releaseScrollLock();
      releaseBack?.();
      root?.remove();
    };
  });
</script>

<div class="tip-sheet-root" style:z-index={LAYER} bind:this={rootEl}>
  <button
    type="button"
    class="tip-sheet-backdrop"
    tabindex="-1"
    aria-hidden="true"
    aria-label="Close details"
    onclick={onclose}
  ></button>
  <div
    bind:this={sheetEl}
    class="tip-sheet"
    role="dialog"
    aria-modal="true"
    aria-label={label}
    tabindex="-1"
  >
    <button
      type="button"
      class="tip-sheet-close"
      aria-label="Close details"
      onclick={onclose}
    >
      <IconX size={16} strokeWidth={2.25} />
    </button>
    <div class="tip-sheet-body">
      {@render children()}
    </div>
  </div>
</div>

<style>
  .tip-sheet-root {
    position: fixed;
    inset: 0;
    display: grid;
    place-items: end center;
    padding: 0.75rem;
  }

  .tip-sheet-backdrop {
    position: absolute;
    inset: 0;
    border: 0;
    padding: 0;
    cursor: pointer;
    background: color-mix(in srgb, black 55%, transparent);
    backdrop-filter: blur(2px);
  }

  .tip-sheet {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    width: min(24rem, 100%);
    max-height: min(70dvh, 32rem);
    padding: 1rem;
    border-radius: var(--tip-radius);
    background: var(--tip-bg);
    color: var(--tip-fg);
    box-shadow: var(--tip-shadow);
  }

  .tip-sheet-body {
    overflow: auto;
    overscroll-behavior: contain;
    -webkit-overflow-scrolling: touch;
    min-height: 0;
    flex: 1 1 auto;
    /* Keeps the first line clear of the floating close button. */
    padding-right: 1.5rem;
  }

  /* Readable sheet sizes in px — larger than hover tip, not rem-scaled. */
  .tip-sheet-body :global(.tip-detail-text) {
    font-size: 14px;
    line-height: 1.35;
  }

  .tip-sheet-body :global(.tip-detail-text.tip-detail-text--small) {
    font-size: 13px;
    line-height: 1.45;
  }

  .tip-sheet-close {
    position: absolute;
    top: 0.5rem;
    right: 0.5rem;
    display: grid;
    place-items: center;
    width: 1.75rem;
    height: 1.75rem;
    border: 0;
    border-radius: var(--radius-md);
    background: transparent;
    color: color-mix(in srgb, var(--background-color) 65%, transparent);
    cursor: pointer;
    transition: var(--control-transition);
  }

  .tip-sheet-close:hover {
    color: var(--background-color);
    background: color-mix(in srgb, var(--background-color) 12%, transparent);
  }

  @media (min-width: 640px) {
    .tip-sheet-root {
      place-items: center;
      padding: 1.25rem;
    }
  }
</style>
