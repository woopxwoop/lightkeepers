<script lang="ts">
  /** Counts what spare materials could be crafted into. Blue while on. */
  let { on, onchange }: { on: boolean; onchange: (on: boolean) => void } =
    $props();
</script>

<button
  type="button"
  role="switch"
  aria-checked={on}
  onclick={() => onchange(!on)}
>
  Craft spare materials
  <span class="track"><span class="knob"></span></span>
</button>

<style>
  button {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    min-height: 2.25rem;
    padding: 0 0.75rem 0 0.875rem;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
    transition: var(--control-transition);
  }

  button:hover {
    background: var(--control-fill-hover);
  }

  .track {
    width: 2rem;
    height: 1.125rem;
    padding: 2px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--foreground-color) 32%, transparent);
    transition: background-color 180ms var(--control-ease);
  }

  .knob {
    display: block;
    width: 0.875rem;
    height: 0.875rem;
    border-radius: var(--radius-pill);
    background: var(--foreground-color);
    transition:
      transform 180ms var(--control-ease),
      background-color 180ms var(--control-ease);
  }

  [aria-checked="true"] .track {
    background: var(--crafting-color);
  }

  [aria-checked="true"] .knob {
    background: var(--background-color);
    transform: translateX(0.875rem);
  }

  @media (max-width: 800px) {
    button {
      justify-content: space-between;
      width: 100%;
      min-height: 2.75rem;
      padding: 0;
      background: transparent;
    }

    button:hover {
      background: transparent;
    }
  }
</style>
