<script lang="ts" generics="T extends string">
  /** Pick one of a few options by what it looks like (selected: ADR-0012). */
  import type { Snippet } from "svelte";

  let {
    label,
    options,
    columns = options.length,
    value,
    onchange,
    preview,
  }: {
    label: string;
    options: readonly { value: T; label: string }[];
    /** Raise above the option count to keep tall previews small. */
    columns?: number;
    value: T;
    onchange: (value: T) => void;
    preview: Snippet<[T]>;
  } = $props();
</script>

<div class="choices" role="group" aria-label={label} style:--columns={columns}>
  {#each options as option (option.value)}
    <button
      type="button"
      aria-pressed={option.value === value}
      onclick={() => onchange(option.value)}
    >
      <span class="preview" aria-hidden="true"
        >{@render preview(option.value)}</span
      >
      <span class="caption">{option.label}</span>
    </button>
  {/each}
</div>

<style>
  .choices {
    display: grid;
    grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    gap: 0.75rem;
    width: 100%;
    max-width: 32rem;
  }

  button {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 0;
    border: 2px solid transparent;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-mid);
    cursor: pointer;
    transition: var(--control-transition);
  }

  button:hover {
    background: var(--control-fill-hover);
    color: var(--foreground-color);
  }

  button[aria-pressed="true"] {
    border-color: var(--foreground-color);
    background: var(--foreground-color);
    color: var(--background-color);
  }

  .preview {
    display: block;
    width: 100%;
  }

  .caption {
    display: block;
    width: 100%;
    padding: 0.5rem 0.25rem;
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 500;
    text-align: center;
  }
</style>
