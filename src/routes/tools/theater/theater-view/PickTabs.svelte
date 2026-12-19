<script lang="ts" generics="T extends string">
  /** Segmented choice with a second line under each label. */
  import { handleKeyboardClick, handlePointerAction } from "#lib/ui/pointer.js";

  let {
    options,
    value,
    onpick,
    label,
  }: {
    options: { value: T; label: string; note: string }[];
    value: T;
    onpick: (value: T) => void;
    label: string;
  } = $props();
</script>

<div class="picks" role="group" aria-label={label}>
  {#each options as option (option.value)}
    <button
      type="button"
      class="pick"
      aria-pressed={value === option.value}
      onpointerdown={(event) =>
        handlePointerAction(event, () => onpick(option.value))}
      onclick={(event) =>
        handleKeyboardClick(event, () => onpick(option.value))}
    >
      <span>{option.label}</span>
      <span class="note">{option.note}</span>
    </button>
  {/each}
</div>

<style>
  .picks {
    display: flex;
    gap: 0.2rem;
    padding: 0.2rem;
    border-radius: var(--radius-md);
    background: var(--control-fill);
  }

  .pick {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    padding: 0.4rem 0.35rem;
    border-radius: calc(var(--radius-md) - 2px);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--foreground-mid);
    transition: var(--control-transition);
    touch-action: manipulation;
  }

  .note {
    font-size: var(--text-xs);
    font-weight: 500;
    opacity: 0.8;
  }

  .pick:hover {
    color: var(--foreground-color);
    background: var(--control-fill-hover);
  }

  /* ADR-0012: selected = cream fill, dark text. */
  .pick[aria-pressed="true"] {
    background: var(--foreground-color);
    color: var(--background-color);
  }
</style>
