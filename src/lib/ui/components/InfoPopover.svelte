<script lang="ts">
  import { tick } from "svelte";
  import type { Snippet } from "svelte";
  import { animationsEnabled } from "#lib/stores/preferences.js";

  let {
    label,
    children,
    icon,
    class: className = "",
    panelClass = "",
    align = "center",
    anchorSelector = "",
  }: {
    /** Inline trigger text — underlined to signal it explains itself. */
    label: string;
    children: Snippet;
    /** Optional leading icon inside the trigger button. */
    icon?: Snippet;
    class?: string;
    /** Extra class on the floating panel (portaled to body). */
    panelClass?: string;
    /** Horizontal anchor of the panel relative to the trigger. */
    align?: "start" | "center" | "end";
    /**
     * When set, panel left + width match `trigger.closest(anchorSelector)`
     * (e.g. a column). Vertical placement still uses the trigger.
     */
    anchorSelector?: string;
  } = $props();

  const EDGE = 8;
  const GAP = 8;
  const panelId = $props.id();

  let open = $state(false);
  let rootEl: HTMLSpanElement | undefined = $state();
  let triggerEl: HTMLButtonElement | undefined = $state();
  let panelEl: HTMLSpanElement | undefined = $state();

  function toggle() {
    open = !open;
  }

  function close() {
    open = false;
  }

  function anchorBox(trigger: HTMLElement): DOMRect | null {
    if (!anchorSelector) return null;
    const el = trigger.closest(anchorSelector);
    return el instanceof HTMLElement ? el.getBoundingClientRect() : null;
  }

  /** Viewport-fixed placement so overflow:hidden boards can't clip the panel. */
  function placePanel() {
    const trigger = triggerEl;
    const panel = panelEl;
    if (!trigger || !panel) return;

    const rect = trigger.getBoundingClientRect();
    const box = anchorBox(trigger);
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    panel.style.maxHeight = "";
    if (box) {
      const width = Math.max(0, Math.min(box.width, vw - EDGE * 2));
      panel.style.width = `${width}px`;
      panel.style.maxWidth = `${width}px`;
    } else {
      panel.style.width = "";
      panel.style.maxWidth = "";
    }

    const panelRect = panel.getBoundingClientRect();
    const aboveTop = rect.top - panelRect.height - GAP;
    const belowTop = rect.bottom + GAP;
    const aboveFits = aboveTop >= EDGE;
    const belowFits = belowTop + panelRect.height <= vh - EDGE;

    let top = aboveFits
      ? aboveTop
      : belowFits
        ? belowTop
        : Math.max(EDGE, Math.min(belowTop, vh - panelRect.height - EDGE));

    if (panelRect.height > vh - EDGE * 2) {
      panel.style.maxHeight = `${vh - EDGE * 2}px`;
      top = EDGE;
    }

    const placed = panel.getBoundingClientRect();
    let left: number;
    if (box) {
      left = Math.max(EDGE, Math.min(box.left, vw - placed.width - EDGE));
    } else {
      left =
        align === "start"
          ? rect.left
          : align === "end"
            ? rect.right - placed.width
            : rect.left + rect.width / 2 - placed.width / 2;
      left = Math.max(EDGE, Math.min(left, vw - placed.width - EDGE));
    }

    // Last-resort viewport clamp if content still overflows (e.g. unbroken strings).
    if (!box && placed.width > vw - EDGE * 2) {
      panel.style.maxWidth = `${vw - EDGE * 2}px`;
      left = EDGE;
    }

    panel.style.top = `${top}px`;
    panel.style.left = `${left}px`;
  }

  /** Mount under body so fixed coords stay viewport-relative. */
  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    return {
      destroy() {
        node.remove();
      },
    };
  }

  $effect(() => {
    if (!open) return;

    void tick().then(() => placePanel());

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && rootEl?.contains(target)) return;
      if (target && panelEl?.contains(target)) return;
      close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (target && rootEl?.contains(target)) return;
      if (target && panelEl?.contains(target)) return;
      close();
    };
    const reposition = () => placePanel();

    window.addEventListener("pointerdown", onPointerDown, true);
    // Capture: take Escape before a sheet below does, so only the popover closes.
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("focusin", onFocusIn);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
    };
  });
</script>

<span class="info-popover {className}" bind:this={rootEl}>
  <button
    type="button"
    class="info-trigger"
    class:info-trigger-with-icon={!!icon}
    bind:this={triggerEl}
    aria-expanded={open}
    aria-controls={panelId}
    aria-describedby={open ? panelId : undefined}
    onclick={toggle}
  >
    {#if icon}
      <span class="info-trigger-icon" aria-hidden="true">{@render icon()}</span>
    {/if}
    {label}
  </button>

  {#if open}
    <!-- Panel is overflow:auto — must be focusable so keyboard users can scroll it. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <span
      id={panelId}
      class="info-panel {panelClass}"
      class:info-panel-animated={$animationsEnabled}
      role="tooltip"
      tabindex="0"
      data-open="true"
      bind:this={panelEl}
      use:portal
    >
      {@render children()}
    </span>
  {/if}
</span>

<style>
  .info-popover {
    position: relative;
    display: inline-flex;
  }

  .info-trigger {
    font: inherit;
    letter-spacing: inherit;
    text-transform: inherit;
    color: inherit;
    background: transparent;
    border: none;
    padding: 0;
    cursor: pointer;
    text-decoration: underline;
    text-decoration-style: dotted;
    text-underline-offset: 0.15em;
    transition: var(--control-transition);
  }

  .info-trigger-with-icon {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }

  .info-trigger-with-icon .info-trigger-icon {
    display: inline-flex;
    flex-shrink: 0;
    opacity: 0.9;
  }

  .info-trigger:hover,
  .info-trigger[aria-expanded="true"] {
    color: var(--foreground-color);
  }

  .info-panel {
    position: fixed;
    top: 0;
    left: 0;
    /* Above ModalSheet (120+): a popover can open from inside a sheet. */
    z-index: 200;
    display: block;
    width: max-content;
    max-width: min(16rem, calc(100vw - 2rem));
    padding: 0.6rem 0.75rem;
    border-radius: var(--tip-radius);
    /* Fixed px so the panel keeps its own scale inside small meta text. */
    font-size: 12px;
    line-height: 1.45;
    letter-spacing: normal;
    text-transform: none;
    text-align: left;
    overflow: auto;
    background: var(--tip-bg);
    color: var(--tip-fg);
    box-shadow: var(--tip-shadow);
  }

  .info-panel-animated {
    animation: info-panel-in 0.12s ease-out;
  }

  @keyframes info-panel-in {
    from {
      opacity: 0;
      translate: 0 4px;
    }
  }
</style>
