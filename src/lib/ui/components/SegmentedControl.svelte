<script lang="ts" generics="T extends string">
  import { handleKeyboardClick, handlePointerAction } from "#lib/ui/pointer.js";

  type Option = { value: T; label: string };

  let {
    options,
    value = $bindable(),
    class: className = "",
    fill = false,
    "aria-label": ariaLabel = "Options",
  }: {
    options: readonly Option[];
    value: T;
    class?: string;
    /** For names: written as given, and sharing the full width on a phone. */
    fill?: boolean;
    "aria-label"?: string;
  } = $props();
</script>

<div
  class="segmented {className}"
  class:fill
  role="group"
  aria-label={ariaLabel}
>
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
    border-radius: calc(var(--radius-md) + 0.2rem);
    background: var(--control-fill);
  }

  .segment {
    min-height: calc(var(--control-height) - 0.4rem);
    padding: 0 0.8rem;
    font-size: var(--text-sm);
    font-weight: 600;
    text-transform: capitalize;
    border-radius: var(--radius-md);
    color: var(--foreground-mid);
    transition: var(--control-transition);
    touch-action: manipulation;
  }

  .fill .segment {
    text-transform: none;
  }

  @media (max-width: 640px) {
    .fill {
      display: flex;
    }

    .fill .segment {
      flex: 1;
    }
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
    background: var(--display-color);
    color: var(--display-ink);
  }
</style>
