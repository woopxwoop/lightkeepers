<script lang="ts">
  /**
   * One Build Audit queue row: portrait, name, usage and at most two short
   * tags. Selecting it shows the character in the detail panel (desktop) or
   * the bottom sheet (phone); the numbers live there, not here.
   */
  import type { CharacterOwned } from "#lib/definitions.js";
  import type { AuditRowTag } from "#lib/roster/audit-view.js";
  import { elementBg } from "#lib/characters/element-colors.js";
  import CrownGain from "#lib/ui/components/CrownGain.svelte";
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";

  let {
    character,
    tags = [],
    ignored = false,
    rank = null,
    usage = null,
    selected = false,
    onselect,
  }: {
    character: CharacterOwned;
    tags?: AuditRowTag[];
    /** Not checked: greyed portrait. */
    ignored?: boolean;
    /** Omitted for the On track list, which isn't a queue. */
    rank?: number | null;
    /** Stygian usage, already formatted ("62%"). */
    usage?: string | null;
    /** Shown in the detail panel right now. */
    selected?: boolean;
    onselect: () => void;
  } = $props();

  let name = $derived(character.name ?? character.name_id);
</script>

<li>
  <button
    type="button"
    id="audit-row-{character.name_id}"
    class="queue-row"
    class:selected
    aria-current={selected ? "true" : undefined}
    onclick={onselect}
  >
    {#if rank != null}
      <span class="queue-rank" aria-hidden="true">{rank}</span>
    {/if}
    <span
      class="queue-portrait"
      class:ignored
      style="background: {elementBg(character.element)};"
    >
      <CharacterIcon {character} iconStyle="enka" loading="lazy" />
    </span>
    <span class="queue-text">
      <span class="queue-title">
        <span class="queue-name">{name}</span>
        {#if usage}
          <span class="queue-usage">
            <span class="sr-only">Stygian usage</span>{usage}
          </span>
        {/if}
      </span>
      {#if tags.length > 0}
        <span class="queue-tags">
          {#each tags as tag ("crown" in tag ? "crown" : tag.text)}
            {#if "crown" in tag}
              <span class="queue-tag tag-plain">
                <CrownGain crown={tag.crown} count={tag.count} iconOnly />
              </span>
            {:else}
              <span class="queue-tag tag-{tag.tone}">{tag.text}</span>
            {/if}
          {/each}
        </span>
      {/if}
    </span>
  </button>
</li>

<style>
  .queue-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    min-height: 4rem;
    padding: 0.55rem 0.75rem 0.55rem 0.4rem;
    border: var(--border-width) solid transparent;
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--foreground-color) 3%, transparent);
    color: var(--foreground-color);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: var(--control-transition);
  }

  .queue-row:hover {
    background: var(--control-fill-hover);
  }

  .queue-row.selected {
    background: color-mix(in srgb, var(--foreground-color) 10%, transparent);
    border-color: color-mix(in srgb, var(--foreground-color) 50%, transparent);
  }

  .queue-row:focus-visible {
    outline: 2px solid var(--foreground-color);
    outline-offset: 2px;
  }

  .queue-rank {
    flex: 0 0 1.5rem;
    text-align: center;
    font-family: var(--font-display);
    font-size: var(--text-base);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--foreground-mid);
  }

  .queue-portrait {
    flex-shrink: 0;
    display: block;
    width: 44px;
    height: 44px;
    overflow: hidden;
    border-radius: var(--radius-md);
  }

  .queue-portrait.ignored {
    filter: grayscale(1);
  }

  .queue-text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .queue-title {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .queue-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-base);
    font-weight: 700;
  }

  .queue-usage {
    flex-shrink: 0;
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    color: var(--foreground-mid);
  }

  .queue-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .queue-tag {
    display: inline-flex;
    align-items: center;
    padding: 0.1rem 0.45rem;
    border-radius: var(--radius-sm);
    font-size: var(--text-xs);
    font-weight: 600;
    white-space: nowrap;
  }

  .tag-plain {
    border: var(--border-width) solid
      color-mix(in srgb, var(--foreground-color) 16%, transparent);
    color: var(--foreground-mid);
  }

  .tag-strong {
    background: color-mix(in srgb, var(--fix-strong) 14%, transparent);
    color: var(--fix-strong);
  }

  .tag-mild {
    background: color-mix(in srgb, var(--fix-mild) 12%, transparent);
    color: var(--fix-mild);
  }
</style>
