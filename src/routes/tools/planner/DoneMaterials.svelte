<script lang="ts">
  /** What the player already has enough of, folded away. */
  import { slide } from "svelte/transition";
  import { prefersReducedMotion } from "svelte/motion";
  import { assetUrl } from "#lib/asset-urls.js";
  import type { MaterialAmount } from "#lib/planner/material-cards.js";
  import { formatShortCount } from "#lib/planner/planner-cost-view.js";
  import Count from "#lib/ui/components/Count.svelte";
  import type { CountMotion } from "#lib/ui/count-motion.svelte.js";
  import IconChevronDown from "#lib/ui/icons/IconChevronDown.svelte";

  let {
    materials,
    motion,
  }: { materials: MaterialAmount[]; motion: CountMotion } = $props();

  let open = $state(false);
</script>

<div class="done">
  <button
    type="button"
    aria-expanded={open}
    aria-controls={open ? "done-materials" : undefined}
    onclick={() => (open = !open)}
  >
    <svg class="check" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
    <span class="label">Done</span>
    <span class="count"><Count value={materials.length} {motion} /></span>
    <span class="chevron" class:open>
      <IconChevronDown size={12} strokeWidth={2.5} />
    </span>
  </button>
  {#if open}
    <ul
      id="done-materials"
      transition:slide={{ duration: prefersReducedMotion.current ? 0 : 180 }}
    >
      {#each materials as { id, name, icon, needed } (id)}
        <li title={name}>
          <img
            src={assetUrl(icon)}
            alt={name}
            width="46"
            height="46"
            loading="lazy"
          />
          {formatShortCount(needed)}
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .done {
    display: grid;
    gap: 2px;
  }

  button {
    display: flex;
    align-items: center;
    gap: 0.625rem;
    width: 100%;
    min-height: 2.875rem;
    padding: 0 1rem;
    border-radius: var(--radius-lg);
    background: var(--background-mid);
    font-size: var(--text-md);
    font-weight: 600;
    text-align: left;
    transition: var(--control-transition);
  }

  button:hover {
    background: var(--surface-inset);
  }

  .check {
    width: 1rem;
    height: 1rem;
    fill: none;
    stroke: color-mix(
      in srgb,
      var(--crafting-color) var(--crafting),
      var(--gain-strong)
    );
    stroke-width: 3;
  }

  .label {
    flex: 1;
  }

  .count {
    color: var(--foreground-mid);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .chevron {
    display: flex;
    transition: transform 180ms var(--control-ease);
  }

  .chevron.open {
    transform: rotate(180deg);
  }

  ul {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(3.875rem, 1fr));
    gap: 0.875rem 0.5rem;
    padding: 1.125rem 0.875rem;
    border-radius: var(--radius-lg);
    background: var(--background-mid);
  }

  li {
    display: grid;
    justify-items: center;
    gap: 2px;
    color: var(--foreground-mid);
    font-size: var(--text-sm);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  img {
    width: 2.875rem;
    height: 2.875rem;
    object-fit: contain;
  }

  @media (max-width: 800px) {
    ul {
      grid-template-columns: repeat(auto-fill, minmax(3.5rem, 1fr));
      gap: 0.75rem 0.375rem;
      padding-inline: 0.5rem;
    }
  }
</style>
