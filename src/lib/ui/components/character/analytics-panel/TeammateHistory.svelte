<script lang="ts">
  import HoverTooltip from "#lib/ui/components/HoverTooltip.svelte";
  import type { Character } from "#lib/definitions.js";
  import type { TeamHistory } from "#lib/characters/character-analytics-view.js";
  import { characterHeadshotUrl } from "#lib/characters/emotes.js";
  import { shownEmotes } from "#lib/stores/preferences.js";

  /** Her teams over the last versions: teammates in fixed columns, usage per version. */
  let {
    history,
    mapping,
    ownedNameIdsSet,
    characterName,
  }: {
    history: TeamHistory;
    mapping: Map<string, Character>;
    ownedNameIdsSet: Set<string>;
    characterName: string;
  } = $props();

  /** Usage cell fill: stronger with usage, capped so text stays legible. */
  const cellAlpha = (v: number) => Math.min(0.85, 0.12 + v / 50);
  const nameOf = (id: string) => mapping.get(id)?.name ?? id;
</script>

<section class="analytics-block" aria-labelledby="analytics-teams-title">
  <h2 class="section-title" id="analytics-teams-title">
    Teammates, last {history.versions.length} versions
  </h2>
  <div
    class="history"
    style:--cols={history.versions.length}
    style:--mates={history.rows[0]!.teammates.length}
  >
    <span class="history-corner"></span>
    {#each history.versions as v, i (v.version_number)}
      <span
        class="history-ver"
        class:is-latest={i === history.versions.length - 1}>{v.label}</span
      >
    {/each}
    {#each history.rows as row (row.key)}
      <span
        class="history-team"
        aria-label={row.teammates
          .filter(Boolean)
          .map((k) => nameOf(k!))
          .join(", ")}
      >
        {#each row.teammates as mate, m (m)}
          {#if mate}
            <span class="face-wrap group relative">
              <img
                class="face"
                class:unowned={!ownedNameIdsSet.has(mate)}
                src={characterHeadshotUrl($shownEmotes, mate)}
                alt=""
                loading="lazy"
                decoding="async"
              />
              <HoverTooltip class="max-w-56" label={nameOf(mate)}>
                <div class="tip-detail-text font-semibold">{nameOf(mate)}</div>
                {#if !ownedNameIdsSet.has(mate)}
                  <div class="tip-detail-text tip-detail-text--small mt-1">
                    Not in your roster
                  </div>
                {/if}
              </HoverTooltip>
            </span>
          {:else}
            <span class="face face-empty"></span>
          {/if}
        {/each}
      </span>
      {#each row.cells as v, i (i)}
        {#if v === null}
          <span class="cell cell-none" aria-label="not in top teams">—</span>
        {:else}
          <span
            class="cell"
            class:is-latest={i === row.cells.length - 1}
            class:dark-text={cellAlpha(v) > 0.5}
            style:--fill="{Math.round(cellAlpha(v) * 100)}%"
            >{v.toFixed(1)}</span
          >
        {/if}
      {/each}
    {/each}
  </div>
  <p class="section-lede history-note">
    Usage % of each team in its version. — means it wasn't among
    {characterName}'s top teams that version.
  </p>
</section>

<style>
  .face-wrap {
    display: inline-flex;
  }

  .analytics-block {
    margin-top: var(--space-6);
  }

  .history {
    --face: 3rem;
    display: grid;
    grid-template-columns: auto repeat(var(--cols), minmax(2.6rem, 1fr));
    gap: 0.4rem;
    align-items: center;
    margin-top: var(--space-3);
  }

  .history-ver {
    color: var(--foreground-mid);
    font-size: var(--text-xs);
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .history-ver.is-latest {
    color: var(--foreground-color);
    font-weight: 600;
  }

  .history-team {
    display: flex;
    gap: 0.3rem;
    min-width: max-content;
    padding-right: 0.4rem;
  }

  .face {
    width: var(--face);
    height: var(--face);
    border-radius: 0.6rem;
    background: var(--control-fill);
    object-fit: contain;
  }

  .face.unowned {
    opacity: 0.45;
    filter: grayscale(0.6);
  }

  .cell {
    display: grid;
    place-items: center;
    height: var(--face);
    border-radius: 0.45rem;
    background: color-mix(in srgb, var(--data-1) var(--fill), transparent);
    color: var(--foreground-color);
    font-size: var(--text-xs);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .cell.dark-text {
    color: var(--background-color);
  }

  .cell.is-latest {
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--foreground-color) 50%, transparent);
  }

  .cell-none {
    background: none;
    color: color-mix(in srgb, var(--foreground-color) 30%, transparent);
    font-weight: 500;
  }

  .history-note {
    margin-top: var(--space-3);
  }

  @media (max-width: 40rem) {
    .history {
      --face: 2rem;
      grid-template-columns: auto repeat(var(--cols), minmax(0, 1fr));
      gap: 0.25rem;
    }

    .cell {
      font-size: 0.6875rem;
    }

    .history-team {
      gap: 0.2rem;
      padding-right: 0.2rem;
    }
  }
</style>
