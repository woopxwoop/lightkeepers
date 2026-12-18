<script lang="ts" generics="T extends string">
  import { handleKeyboardClick, handlePointerAction } from "#lib/ui/pointer.js";

  type Option = { value: T; label: string };

  let {
    options,
    value = $bindable(),
    class: className = "",
    "aria-label": ariaLabel = "Options",
  }: {
    options: readonly Option[];
    value: T;
    class?: string;
    "aria-label"?: string;
  } = $props();
</script>

<div class="segmented {className}" role="group" aria-label={ariaLabel}>
  {#each options as option (option.value)}
    <button
      type="button"
      class="segment"
      class:segment-active={value === option.value}
      aria-pressed={value === option.value}
      onpointerdown={(event) =>
        handlePointerAction(event, () => (value = option.value))}
      onclick={(event) =>
        handleKeyboardClick(event, () => (value = option.value))}
    >
      {option.label}
    </button>
  {/each}
</div>

<style>
  .segmented {
    display: inline-flex;
    gap: 0.15rem;
    padding: 0.2rem;
    border-radius: var(--radius-md);
    background: var(--control-fill);
  }

  .segment {
    padding: 0.35rem 0.75rem;
    font-size: var(--text-sm);
    text-transform: capitalize;
    border-radius: calc(var(--radius-md) - 2px);
    color: var(--foreground-mid);
    transition: var(--control-transition);
    touch-action: manipulation;
  }

  .segment:hover:not(.segment-active) {
    color: var(--foreground-color);
    background: var(--control-fill-hover);
  }

  .segment:active:not(.segment-active) {
    background: color-mix(in srgb, var(--foreground-color) 12%, transparent);
  }

  /* ADR-0012: selected = cream fill, dark text. */
  .segment-active {
    background: var(--foreground-color);
    color: var(--background-color);
  }

  .segment:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }
</style>
