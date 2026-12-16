<script lang="ts">
  import HoverTooltip from "#lib/ui/components/HoverTooltip.svelte";
  /**
   * Pick one of the character's example teams: each chip is just the three
   * teammates' head portraits (team names can be very long). The selected
   * chip is outlined; the full name is in its tooltip.
   */
  import { resolve } from "$app/paths";
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import IconFileSearch from "#lib/ui/icons/IconFileSearch.svelte";
  import {
    exampleFeaturedAndMates,
    exampleTeamKeys,
  } from "#lib/characters/character-builds.js";
  import type { CharacterBuildExample } from "#lib/types/investment.js";
  import type { CharacterOwned } from "#lib/definitions.js";

  let {
    examples,
    active,
    goodKey,
    goodKeyMap,
    onselect,
  }: {
    examples: CharacterBuildExample[];
    active: CharacterBuildExample;
    goodKey: string;
    goodKeyMap: Map<string, CharacterOwned>;
    onselect: (stateKey: string) => void;
  } = $props();

  function mates(example: CharacterBuildExample) {
    return exampleFeaturedAndMates(exampleTeamKeys(example), goodKey).mates;
  }
</script>

<div class="team-chips">
  <div class="chips" role="radiogroup" aria-label="Example team">
    {#each examples as example (example.state_key)}
      {@const selected = example.state_key === active.state_key}
      <button
        type="button"
        role="radio"
        class="chip group relative"
        aria-checked={selected}
        aria-label={example.team_name}
        onclick={() => onselect(example.state_key)}
      >
        <HoverTooltip class="max-w-64" label={example.team_name} hoverOnly>
          <div class="tip-detail-text font-semibold">{example.team_name}</div>
        </HoverTooltip>
        {#each mates(example) as mate, i (i)}
          {@const character = mate ? goodKeyMap.get(mate) : undefined}
          <span class="face">
            {#if character}
              <CharacterIcon {character} iconStyle="enka" loading="lazy" />
            {/if}
          </span>
        {/each}
      </button>
    {/each}
  </div>
  <a
    class="details"
    href={resolve(`teams/${active.team_key}`)}
    aria-label="View team details"
    title="View team details"><IconFileSearch size={18} /></a
  >
</div>

<style>
  .team-chips {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    min-width: 0;
  }

  .chip {
    display: flex;
    gap: 0.25rem;
    padding: 0.3rem;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    box-shadow: inset 0 0 0 var(--border-width) rgb(255 255 255 / 0.14);
    cursor: pointer;
    transition: var(--control-transition);
  }

  .chip:hover {
    background: var(--control-fill-hover);
  }

  .chip[aria-checked="true"] {
    background: rgb(255 255 255 / 0.08);
    box-shadow: inset 0 0 0 1.5px var(--foreground-color);
  }

  .chip:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  .face {
    width: 2.25rem;
    height: 2.25rem;
    overflow: hidden;
    border-radius: var(--radius-sm);
    background: rgb(255 255 255 / 0.06);
  }

  .face :global(img) {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .details {
    flex-shrink: 0;
    display: grid;
    place-items: center;
    width: 2.25rem;
    height: 2.25rem;
    margin-left: auto;
    border-radius: var(--radius-sm);
    color: var(--foreground-mid);
  }

  .details:hover {
    color: var(--foreground-color);
    background: var(--control-fill);
  }
</style>
