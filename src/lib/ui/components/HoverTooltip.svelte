<script module lang="ts">
  /** A short rest before the first tip, so crossing a row doesn't flicker. */
  const OPEN_DELAY = 120;
  /** Moving on to another tip this soon after one closes shows it at once. */
  const WARM_MS = 300;
  let lastHiddenAt = -Infinity;
</script>

<script lang="ts">
  import { onMount, tick } from "svelte";
  import type { Snippet } from "svelte";
  import { animationsEnabled } from "#lib/stores/preferences.js";
  import TipSheet from "#lib/ui/components/hover-tooltip/TipSheet.svelte";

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
  let tipTriggerEl: HTMLElement | null = null;
  let activeTriggerEl: HTMLElement | null = null;
  let open = $state(false);
  let detailOpen = $state(false);
  let truncated = $state(false);
  /** Skip the fade: this tip takes over from one that just closed. */
  let instant = $state(false);
  let openTimer: ReturnType<typeof setTimeout> | undefined;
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

  /** Hover waits for the pointer to rest, unless a tip was just showing. */
  function scheduleTip(trigger: HTMLElement) {
    clearTimeout(openTimer);
    if (open) return;
    if (performance.now() - lastHiddenAt < WARM_MS) {
      showTip(trigger, true);
      return;
    }
    openTimer = setTimeout(() => showTip(trigger), OPEN_DELAY);
  }

  function showTip(trigger: HTMLElement, warm = false) {
    clearTimeout(openTimer);
    if (detailOpen || open) return;
    tipTriggerEl = trigger;
    instant = warm;
    // In place before it shows, so it never fades in at its last position.
    place(trigger);
    open = true;
    onopen?.();
    updateTriggerDescription(trigger, true);
    // Async tip content (onopen loads) can grow the body after the first frame.
    bodyObserver?.disconnect();
    if (tipBodyEl) bodyObserver?.observe(tipBodyEl);
    requestAnimationFrame(() => remeasure(trigger));
  }

  function hideTip() {
    clearTimeout(openTimer);
    if (!open) return;
    bodyObserver?.disconnect();
    open = false;
    instant = false;
    lastHiddenAt = performance.now();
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

  function openDetail(event: Event) {
    const trigger = event.currentTarget as HTMLElement;
    if (isInteractiveDescendant(event.target, trigger)) return;

    event.preventDefault();
    event.stopPropagation();
    clearTimeout(openTimer);
    // The mouse already shows the whole tip, so its click only opens the
    // sheet when there is more to read. Touch and keys always open it.
    if (
      event instanceof PointerEvent &&
      event.pointerType === "mouse" &&
      event.detail > 0 &&
      !truncated
    ) {
      showTip(trigger);
      return;
    }
    tipTriggerEl = null;
    activeTriggerEl = trigger;
    open = false;
    truncated = false;
    updateTriggerDescription(trigger, false);
    detailOpen = true;
    onopen?.();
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

    const onPointerEnter = (event: PointerEvent) => {
      // Touch gets the sheet on tap; a tip here would only flash first.
      if (event.pointerType === "touch") return;
      pointerActive = true;
      scheduleTip(trigger);
    };
    const onPointerLeave = () => {
      pointerActive = false;
      if (!focusActive) hideTip();
    };
    const onFocusEnter = (event: FocusEvent) => {
      // Keyboard focus only: after a click the tip would stay stuck open.
      if (
        event.target instanceof Element &&
        !event.target.matches(":focus-visible")
      )
        return;
      focusActive = true;
      showTip(trigger);
    };
    const onFocusLeave = (event: FocusEvent) => {
      const related = event.relatedTarget;
      if (related instanceof Node && trigger.contains(related)) return;
      focusActive = false;
      if (!pointerActive) hideTip();
    };
    const reposition = () => {
      if (open) place(trigger);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") hideTip();
    };
    // Dismiss a focused tip before Escape reaches the surrounding drawer.
    const onTriggerKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !open) return;
      event.stopPropagation();
      hideTip();
    };

    trigger.addEventListener("keydown", onTriggerKey);
    trigger.addEventListener("pointerenter", onPointerEnter);
    trigger.addEventListener("pointerleave", onPointerLeave);
    trigger.addEventListener("focusin", onFocusEnter);
    trigger.addEventListener("focusout", onFocusLeave);
    if (!hoverOnly) trigger.addEventListener("click", openDetail);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    window.addEventListener("keydown", onKey);

    return () => {
      clearTimeout(openTimer);
      bodyObserver?.disconnect();
      bodyObserver = null;
      updateTriggerDescription(tipTriggerEl, false);
      updateTriggerDescription(activeTriggerEl, false);
      tipTriggerEl = null;
      trigger.removeEventListener("keydown", onTriggerKey);
      trigger.removeEventListener("pointerenter", onPointerEnter);
      trigger.removeEventListener("pointerleave", onPointerLeave);
      trigger.removeEventListener("focusin", onFocusEnter);
      trigger.removeEventListener("focusout", onFocusLeave);
      trigger.removeEventListener("click", openDetail);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("keydown", onKey);
      tip.remove();
    };
  });
</script>

<!--
  Parent must have Tailwind `group`. Tip portals to document.body so fixed
  positioning survives transformed / overflow:hidden ancestors. Hover stays
  short (max-height + fade). Touch and keys open the full sheet; a mouse click
  does only when the tip is cut off.
-->
<div
  bind:this={tipEl}
  id={tooltipId}
  class="hover-tooltip pointer-events-none fixed w-max max-w-64 text-left {className}"
  class:hover-tooltip-open={open && !detailOpen}
  class:hover-tooltip-truncated={truncated}
  class:hover-tooltip-instant={instant || !$animationsEnabled}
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
      <div class="hover-tooltip-more">Click for more</div>
    {/if}
  {/if}
</div>

{#if detailOpen}
  <TipSheet {label} onclose={closeDetail}>{@render children()}</TipSheet>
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
    /* Above ModalSheet (120+), same as InfoPopover. */
    z-index: 200;
    opacity: 0;
    visibility: hidden;
    /* Grows out of the trigger: starts a few px closer to it. */
    translate: 0 4px;
    transition:
      opacity 0.12s ease-out,
      translate 0.12s ease-out,
      visibility 0.12s;
  }

  .hover-tooltip[data-side="below"] {
    translate: 0 -4px;
  }

  .hover-tooltip.hover-tooltip-open {
    opacity: 1;
    visibility: visible;
    translate: 0 0;
  }

  .hover-tooltip-instant {
    transition: none;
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
    color: color-mix(in srgb, var(--tip-fg) 72%, transparent);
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
</style>
