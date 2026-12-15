<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { Snippet } from "svelte";
  import { acquireBodyScrollLock } from "#lib/ui/body-scroll-lock.js";
  import IconX from "#lib/ui/icons/IconX.svelte";

  let {
    children,
    class: className = "",
    /** Accessible name for the detail sheet. */
    label = "Details",
    onopen,
    hoverOnly = false,
  }: {
    children: Snippet;
    class?: string;
    label?: string;
    /**
     * Runs when the tip or detail sheet opens. The body is always mounted (for
     * measuring), so start on-demand loads for tip-only content here.
     */
    onopen?: () => void;
    /**
     * For triggers that already act on click (select, jump): show on hover and
     * focus only, and leave clicks to the trigger.
     */
    hoverOnly?: boolean;
  } = $props();

  const EDGE = 8;
  const GAP = 10; // room for the arrow
  /** Which side of the trigger the tip sits on; the arrow points back. */
  let tipSide = $state<"above" | "below">("above");
  const tooltipId = $props.id();

  let tipEl: HTMLDivElement | undefined = $state();
  let tipBodyEl: HTMLDivElement | undefined = $state();
  let sheetRootEl: HTMLDivElement | undefined = $state();
  let sheetEl: HTMLDivElement | undefined = $state();
  let tipTriggerEl: HTMLElement | null = null;
  let activeTriggerEl: HTMLElement | null = null;
  let open = $state(false);
  let detailOpen = $state(false);
  let truncated = $state(false);
  let bodyObserver: ResizeObserver | null = null;

  function updateTriggerDescription(trigger: HTMLElement | null, add: boolean) {
    if (!trigger) return;

    const describedBy = new Set(
      (trigger.getAttribute("aria-describedby") ?? "")
        .split(/\s+/)
        .filter(Boolean),
    );

    if (add) {
      describedBy.add(tooltipId);
    } else {
      describedBy.delete(tooltipId);
    }

    if (!describedBy.size) {
      trigger.removeAttribute("aria-describedby");
      return;
    }

    trigger.setAttribute("aria-describedby", [...describedBy].join(" "));
  }

  function getFocusableElements(container: HTMLElement) {
    return Array.from(
      container.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0);
  }

  function focusInitialDetailElement() {
    const sheet = sheetEl;
    if (!sheet) return;

    const focusableElements = getFocusableElements(sheet);
    (focusableElements[0] ?? sheet).focus();
  }

  function trapDetailFocus(event: KeyboardEvent) {
    if (!detailOpen || event.key !== "Tab") return;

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

  /** Prefer above the trigger; flip below / clamp to viewport if needed. */
  function place(trigger: HTMLElement) {
    const tip = tipEl;
    if (!tip) return;

    const t = trigger.getBoundingClientRect();
    const r = tip.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const aboveTop = t.top - r.height - GAP;
    const belowTop = t.bottom + GAP;
    const aboveFits = aboveTop >= EDGE;
    const belowFits = belowTop + r.height <= vh - EDGE;

    let top = aboveFits
      ? aboveTop
      : belowFits
        ? belowTop
        : Math.max(EDGE, Math.min(belowTop, vh - r.height - EDGE));

    let left = t.left + t.width / 2 - r.width / 2;
    left = Math.max(EDGE, Math.min(left, vw - r.width - EDGE));

    tip.style.top = `${top}px`;
    tip.style.left = `${left}px`;
    // Arrow points at the trigger's centre, kept off the rounded corners.
    tipSide = top < t.top ? "above" : "below";
    const arrowX = t.left + t.width / 2 - left;
    tip.style.setProperty(
      "--tip-arrow-x",
      `${Math.max(14, Math.min(arrowX, r.width - 14))}px`,
    );
  }

  function measureTruncation() {
    const tip = tipEl;
    if (!tip) return;
    // The body clips (the tip itself can't, or it would hide the arrow).
    const body = tipBodyEl ?? tip;
    truncated = body.scrollHeight > body.clientHeight + 2;
  }

  function remeasure(trigger: HTMLElement) {
    const wasTruncated = truncated;
    place(trigger);
    measureTruncation();
    // Truncation toggles a footer; re-place once layout settles.
    if (truncated !== wasTruncated) requestAnimationFrame(() => place(trigger));
  }

  function showTip(trigger: HTMLElement) {
    if (detailOpen) return;
    tipTriggerEl = trigger;
    open = true;
    onopen?.();
    updateTriggerDescription(trigger, true);
    // Async tip content (onopen loads) can grow the body after the first frame.
    bodyObserver?.disconnect();
    if (tipBodyEl) bodyObserver?.observe(tipBodyEl);
    requestAnimationFrame(() => remeasure(trigger));
  }

  function hideTip() {
    bodyObserver?.disconnect();
    open = false;
    truncated = false;
    if (!detailOpen) updateTriggerDescription(tipTriggerEl, false);
    tipTriggerEl = null;
  }

  function isInteractiveDescendant(
    target: EventTarget | null,
    trigger: HTMLElement,
  ): boolean {
    if (!(target instanceof Element)) return false;
    const interactive = target.closest(
      'a[href], button, input, select, textarea, summary, [role="button"]',
    );
    return Boolean(
      interactive && interactive !== trigger && trigger.contains(interactive),
    );
  }

  async function openDetail(event: Event) {
    const trigger = event.currentTarget as HTMLElement;
    if (isInteractiveDescendant(event.target, trigger)) return;

    // Every tip opens its sheet on tap / click, truncated or not, so touch
    // users get the same affordance everywhere.
    event.preventDefault();
    event.stopPropagation();
    tipTriggerEl = null;
    activeTriggerEl = trigger;
    open = false;
    truncated = false;
    updateTriggerDescription(trigger, false);
    detailOpen = true;
    onopen?.();
    await tick();
    if (sheetRootEl && sheetRootEl.parentElement !== document.body) {
      document.body.appendChild(sheetRootEl);
    }
    focusInitialDetailElement();
  }

  async function closeDetail() {
    const trigger = activeTriggerEl;
    detailOpen = false;
    await tick();
    trigger?.focus();
    activeTriggerEl = null;
  }

  onMount(() => {
    const tip = tipEl;
    if (!tip) return;

    // Capture before reparenting — parent is the hover trigger (must have `.group`).
    const trigger = tip.parentElement;
    if (!trigger) return;

    // Portal to body so `position: fixed` is viewport-relative. Transformed /
    // overflow:hidden ancestors otherwise clip the tip or become the containing
    // block so viewport coords from getBoundingClientRect land wrong.
    document.body.appendChild(tip);

    if (typeof ResizeObserver !== "undefined") {
      bodyObserver = new ResizeObserver(() => {
        if (open && tipTriggerEl) remeasure(tipTriggerEl);
      });
    }

    let pointerActive = false;
    let focusActive = false;

    const onPointerEnter = () => {
      pointerActive = true;
      showTip(trigger);
    };
    const onPointerLeave = () => {
      pointerActive = false;
      if (!focusActive) hideTip();
    };
    const onFocusEnter = () => {
      focusActive = true;
      showTip(trigger);
    };
    const onFocusLeave = (event: FocusEvent) => {
      const related = event.relatedTarget;
      if (related instanceof Node && trigger.contains(related)) return;
      focusActive = false;
      if (!pointerActive) hideTip();
    };
    const onClick = (event: Event) => {
      void openDetail(event);
    };
    const reposition = () => {
      if (open) place(trigger);
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!detailOpen || !sheetEl) return;

      const target = event.target as Node | null;
      if (target && sheetEl.contains(target)) return;

      focusInitialDetailElement();
    };
    const onKey = (event: KeyboardEvent) => {
      if (!detailOpen) return;

      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        void closeDetail();
        return;
      }

      if (event.key === "Tab") {
        trapDetailFocus(event);
      }
    };

    trigger.addEventListener("pointerenter", onPointerEnter);
    trigger.addEventListener("pointerleave", onPointerLeave);
    trigger.addEventListener("focusin", onFocusEnter);
    trigger.addEventListener("focusout", onFocusLeave);
    if (!hoverOnly) trigger.addEventListener("click", onClick);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    document.addEventListener("focusin", onFocusIn, true);
    window.addEventListener("keydown", onKey);

    return () => {
      bodyObserver?.disconnect();
      bodyObserver = null;
      updateTriggerDescription(tipTriggerEl, false);
      updateTriggerDescription(activeTriggerEl, false);
      tipTriggerEl = null;
      trigger.removeEventListener("pointerenter", onPointerEnter);
      trigger.removeEventListener("pointerleave", onPointerLeave);
      trigger.removeEventListener("focusin", onFocusEnter);
      trigger.removeEventListener("focusout", onFocusLeave);
      trigger.removeEventListener("click", onClick);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
      document.removeEventListener("focusin", onFocusIn, true);
      window.removeEventListener("keydown", onKey);
      tip.remove();
      sheetRootEl?.remove();
    };
  });

  $effect(() => {
    if (!detailOpen) return;
    return acquireBodyScrollLock();
  });
</script>

<!--
  Parent must have Tailwind `group`. Tip portals to document.body so fixed
  positioning survives transformed / overflow:hidden ancestors. Hover stays
  short (max-height + fade); click / tap opens the full detail sheet.
-->
<div
  bind:this={tipEl}
  id={tooltipId}
  class="hover-tooltip pointer-events-none fixed z-50 w-max max-w-64 text-left {className}"
  class:hover-tooltip-open={open && !detailOpen}
  class:hover-tooltip-truncated={truncated}
  data-side={tipSide}
  style="top: 0; left: 0;"
  role="tooltip"
>
  {#if !detailOpen}
    <div class="hover-tooltip-body" bind:this={tipBodyEl}>
      {@render children()}
    </div>
    {#if truncated}
      <div class="hover-tooltip-fade" aria-hidden="true"></div>
      <div class="hover-tooltip-more">Tap for full text</div>
    {/if}
  {/if}
</div>

{#if detailOpen}
  <div class="tip-sheet-root" bind:this={sheetRootEl}>
    <button
      type="button"
      class="tip-sheet-backdrop"
      tabindex="-1"
      aria-hidden="true"
      aria-label="Close details"
      onclick={closeDetail}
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
        onclick={closeDetail}
      >
        <IconX size={16} strokeWidth={2.25} />
      </button>
      <div class="tip-sheet-body">
        {@render children()}
      </div>
    </div>
  </div>
{/if}

<style>
  .hover-tooltip {
    /* Same card as the onboarding tips (app.css --tip-*). Fixed px — tip
       chrome stays compact; rem utilities would track root/body. */
    padding: 0.6rem 0.75rem;
    border-radius: var(--tip-radius);
    background: var(--tip-bg);
    color: var(--tip-fg);
    box-shadow: var(--tip-shadow);
    font-size: 12px;
    line-height: 1.45;
    white-space: normal;
    opacity: 0;
    visibility: hidden;
    transition:
      opacity 0.15s ease,
      visibility 0.15s ease;
  }

  .hover-tooltip-open {
    opacity: 1;
    visibility: visible;
  }

  .hover-tooltip-body {
    display: block;
    max-height: min(10rem, 38dvh);
    overflow: hidden;
  }

  /* Arrow toward the trigger; place() sets data-side and --tip-arrow-x. */
  .hover-tooltip::before {
    content: "";
    position: absolute;
    left: calc(var(--tip-arrow-x, 50%) - 6px);
    width: 12px;
    height: 12px;
    background: var(--tip-bg);
    transform: rotate(45deg);
    border-radius: 2px;
  }

  .hover-tooltip[data-side="above"]::before {
    bottom: -5px;
  }

  .hover-tooltip[data-side="below"]::before {
    top: -5px;
  }

  .hover-tooltip-truncated {
    padding-bottom: 1.35rem;
  }

  .hover-tooltip-fade {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 2.75rem;
    pointer-events: none;
    border-radius: 0 0 var(--tip-radius) var(--tip-radius);
    background: linear-gradient(to top, var(--tip-bg) 35%, transparent);
  }

  .hover-tooltip-more {
    position: absolute;
    left: 0.65rem;
    right: 0.65rem;
    bottom: 0.35rem;
    z-index: 1;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: color-mix(in srgb, var(--background-color) 72%, transparent);
  }

  /* Callers may still pass rem utilities; keep hover tip from scaling up. */
  .hover-tooltip :global(.text-sm),
  .hover-tooltip :global(.text-xs),
  .hover-tooltip :global(.text-\[0\.65rem\]),
  .hover-tooltip :global(.tip-detail-text) {
    font-size: 12px;
    line-height: 1.45;
  }

  .hover-tooltip :global(.text-\[0\.65rem\]),
  .hover-tooltip :global(.tip-detail-text--small) {
    font-size: 11px;
    line-height: 1.4;
  }

  .tip-sheet-root {
    position: fixed;
    inset: 0;
    z-index: 60;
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
