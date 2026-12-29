<script lang="ts">
  /** A code that copies itself when clicked, with a check for a moment. */
  import IconCheck from "#lib/ui/icons/IconCheck.svelte";
  import IconCopy from "#lib/ui/icons/IconCopy.svelte";

  let { code }: { code: string } = $props();

  let result = $state<"copied" | "failed" | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy() {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(code);
      result = "copied";
    } catch {
      result = "failed";
    }
    timer = setTimeout(() => (result = null), 1800);
  }

  $effect(() => () => clearTimeout(timer));
</script>

<button
  type="button"
  aria-label="Copy {code}"
  title="Copy"
  style:--letters={code.length}
  onclick={copy}
>
  <span class="text">{code}</span>
  {#if result === "copied"}
    <IconCheck size={18} />
  {:else}
    <IconCopy size={16} class="copy-icon" />
  {/if}
</button>
<span class="result" class:sr-only={result !== "failed"} role="status">
  {result === "copied" ? "Copied" : result === "failed" ? "Couldn’t copy" : ""}
</span>

<style>
  button {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    min-width: 0;
    min-height: 2.75rem;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: var(--foreground-color);
    font-family: var(--font-display);
    /* Shrinks a long code to one line; a capital is about 0.66em wide. */
    font-size: clamp(
      var(--text-xs),
      (100cqi - 1.8rem) / (var(--letters) * 0.66),
      var(--text-lg)
    );
    font-weight: 600;
    letter-spacing: 0.02em;
    text-align: left;
  }

  button :global(svg) {
    flex-shrink: 0;
  }

  button :global(.copy-icon) {
    opacity: 0.65;
    transition: opacity var(--motion-duration);
  }

  button:hover :global(.copy-icon) {
    opacity: 1;
  }

  /* The official page takes codes of up to 30 characters. */
  .text {
    overflow-wrap: anywhere;
  }

  .result {
    color: var(--foreground-mid);
    font-size: var(--text-sm);
  }
</style>
