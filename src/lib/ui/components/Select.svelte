<script lang="ts" module>
  export type SelectOption<T extends string = string> = {
    value: T;
    label: string;
    description?: string;
  };
</script>

<script lang="ts" generics="Value extends string = string">
  import { tick } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import IconChevronDown from "#lib/ui/icons/IconChevronDown.svelte";

  let {
    value = $bindable("" as Value),
    options = [],
    /** Fixed trigger text (e.g. "Sort"). Defaults to the selected option label. */
    trigger,
    /**
     * `longest` (default): reserve width for the longest option (no layout jump).
     * `value`: size to the active label only — better in tight toolbars / mobile.
     */
    fit = "longest",
    /** Text-only trigger; the portaled menu keeps its normal border. */
    bare = false,
    class: className = "",
    ...rest
  }: {
    value?: Value;
    options?: SelectOption<Value>[];
    trigger?: string;
    fit?: "longest" | "value";
    bare?: boolean;
    class?: string;
  } & Omit<
    HTMLAttributes<HTMLButtonElement>,
    "class" | "children" | "type" | "onclick"
  > = $props();

  const GAP = 6;
  const EDGE = 8;
  const listboxId = $props.id();

  let open = $state(false);
  let triggerEl: HTMLButtonElement | null = $state(null);
  let menuEl: HTMLDivElement | null = $state(null);
  let focusOnOpen = false;

  let selected = $derived(
    options.find((o) => o.value === value) ?? options[0] ?? null,
  );
  let triggerText = $derived(trigger ?? selected?.label ?? "Select");

  /** Viewport-fixed placement so overflow:hidden boards can't clip the menu. */
  function placeMenu() {
    const trigger = triggerEl;
    const menu = menuEl;
    if (!trigger || !menu) return;

    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const alignRight = rect.left + rect.width / 2 >= vw / 2;
    const availableWidth = Math.max(0, vw - EDGE * 2);

    menu.style.minWidth = `${Math.min(Math.max(rect.width, 10 * 16), availableWidth)}px`;
    menu.style.maxWidth = `${availableWidth}px`;
    menu.style.maxHeight = "";

    const menuRect = menu.getBoundingClientRect();
    const belowTop = rect.bottom + GAP;
    const belowSpace = Math.max(0, vh - EDGE - belowTop);
    const aboveSpace = Math.max(0, rect.top - GAP - EDGE);

    let top = belowTop;
    if (menuRect.height <= belowSpace) {
      // Keep the preferred below-trigger placement.
    } else if (menuRect.height <= aboveSpace) {
      top = rect.top - menuRect.height - GAP;
    } else if (aboveSpace > belowSpace) {
      top = EDGE;
      menu.style.maxHeight = `${aboveSpace}px`;
    } else {
      menu.style.maxHeight = `${belowSpace}px`;
    }

    const constrainedRect = menu.getBoundingClientRect();
    let left = alignRight ? rect.right - constrainedRect.width : rect.left;
    const horizontalEdge = vw >= EDGE * 2 ? EDGE : 0;
    const maxLeft = Math.max(
      horizontalEdge,
      vw - constrainedRect.width - horizontalEdge,
    );
    left = Math.max(horizontalEdge, Math.min(left, maxLeft));

    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;
  }

  function toggle(event: MouseEvent) {
    focusOnOpen = !open && event.detail === 0;
    open = !open;
  }

  function openFromKeyboard(event: KeyboardEvent) {
    if (!open && ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      focusOnOpen = true;
      open = true;
    }
  }

  function choose(next: Value) {
    value = next;
    open = false;
  }

  /** Mount the listbox under `body` so fixed coords stay viewport-relative. */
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

    void tick().then(() => {
      placeMenu();
      if (focusOnOpen) {
        focusOnOpen = false;
        const options =
          menuEl?.querySelectorAll<HTMLButtonElement>('[role="option"]');
        const selectedIndex = options
          ? [...options].findIndex(
              (option) => option.getAttribute("aria-selected") === "true",
            )
          : -1;
        options?.[Math.max(0, selectedIndex)]?.focus();
      }
      requestAnimationFrame(placeMenu);
    });

    /**
     * Keys belong to this Select only while it holds focus. Body focus still
     * counts: a pointer-opened menu leaves focus unmoved in some browsers.
     */
    function ownsFocus() {
      const active = document.activeElement;
      if (!active || active === document.body) return true;
      return !!(triggerEl?.contains(active) || menuEl?.contains(active));
    }

    function onKeydown(e: KeyboardEvent) {
      if (!ownsFocus()) return;

      if (e.key === "Escape") {
        e.preventDefault();
        open = false;
        void tick().then(() => triggerEl?.focus());
        return;
      }

      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
      const options = [
        ...(menuEl?.querySelectorAll<HTMLButtonElement>('[role="option"]') ??
          []),
      ];
      if (options.length === 0) return;

      e.preventDefault();
      const current = options.indexOf(
        document.activeElement as HTMLButtonElement,
      );
      let next = current;
      if (e.key === "Home") next = 0;
      else if (e.key === "End") next = options.length - 1;
      else if (e.key === "ArrowDown")
        next = Math.min(current + 1, options.length - 1);
      else next = current < 0 ? options.length - 1 : Math.max(current - 1, 0);
      options[next]?.focus();
    }
    function onPointerDown(e: PointerEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerEl?.contains(target) || menuEl?.contains(target)) return;
      open = false;
    }
    function reposition() {
      placeMenu();
    }

    window.addEventListener("keydown", onKeydown);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("keydown", onKeydown);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  });
</script>

<div class="select {className}">
  <button
    type="button"
    class="select-trigger"
    class:control={!bare}
    class:open
    class:bare
    bind:this={triggerEl}
    aria-expanded={open}
    aria-haspopup="listbox"
    aria-controls={listboxId}
    onkeydown={openFromKeyboard}
    onclick={toggle}
    {...rest}
  >
    <span class="trigger-label" class:fit-value={fit === "value"}>
      {#if trigger || fit === "value"}
        {triggerText}
      {:else}
        {#each options as opt (opt.value)}
          <span
            class="trigger-option"
            class:active={opt.value === selected?.value}
            aria-hidden={opt.value !== selected?.value}
          >
            {opt.label}
          </span>
        {:else}
          {triggerText}
        {/each}
      {/if}
    </span>
    <span class="chevron" class:open>
      <IconChevronDown size={10} strokeWidth={2.5} />
    </span>
  </button>
  {#if open}
    <div
      id={listboxId}
      class="select-menu"
      role="listbox"
      use:portal
      bind:this={menuEl}
    >
      {#each options as opt (opt.value)}
        <button
          type="button"
          role="option"
          aria-selected={value === opt.value}
          class="select-option"
          class:selected={value === opt.value}
          onclick={() => choose(opt.value)}
        >
          {#if opt.description}
            <span class="option-name">{opt.label}</span>
            <span class="option-description">{opt.description}</span>
          {:else}
            {opt.label}
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .select {
    position: relative;
    display: inline-flex;
    min-width: 0;
  }

  .select-trigger {
    max-width: 100%;
  }

  .select-trigger.open {
    background: var(--control-fill-hover);
  }

  .select-trigger.bare {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    /* Padding-free by design, so hold the hit area open with a min-height. */
    min-height: 1.75rem;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--foreground-mid);
    font-size: var(--text-xs);
    cursor: pointer;
    transition: var(--control-transition);
  }

  .select-trigger.bare:hover,
  .select-trigger.bare.open {
    background: transparent;
    color: var(--foreground-color);
  }

  /* Stack every option label so the trigger width fits the longest. */
  .trigger-label {
    display: inline-grid;
    justify-items: start;
    text-align: left;
  }

  .trigger-label.fit-value {
    display: inline;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .trigger-option {
    grid-area: 1 / 1;
    visibility: hidden;
    white-space: nowrap;
  }

  .trigger-option.active {
    visibility: visible;
  }

  .chevron {
    display: inline-flex;
    transition: transform var(--motion-duration-slow) var(--motion-ease-out);
  }

  .chevron.open {
    transform: rotate(180deg);
  }

  .select-menu {
    position: fixed;
    z-index: 200;
    min-width: 10rem;
    box-sizing: border-box;
    overflow-y: auto;
    padding: 0.25rem;
    border-radius: var(--radius-md);
    border: var(--border-width) solid rgba(255, 255, 255, 0.22);
    background: var(--background-mid);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
  }

  .select-option {
    display: block;
    width: 100%;
    padding: 0.45rem 0.65rem;
    text-align: left;
    font-size: var(--text-xs);
    color: var(--foreground-mid);
    background: transparent;
    border: none;
    border-radius: var(--radius-sm);
    cursor: pointer;
    transition: var(--control-transition);
  }

  .option-name {
    font-weight: 600;
  }

  .option-description {
    font-size: var(--text-xs);
    display: block;
    max-width: 17rem;
    white-space: normal;
    color: var(--foreground-mid);
    line-height: 1.4;
  }

  .select-option:hover {
    color: var(--foreground-color);
    background: var(--surface-quiet);
  }

  .select-option.selected {
    color: var(--foreground-color);
    background: color-mix(in srgb, var(--foreground-color) 8%, transparent);
  }
</style>
