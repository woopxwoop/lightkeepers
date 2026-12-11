<script lang="ts">
  /**
   * Top of a Stygian field card: the boss art band, fading into the card,
   * with the field pill, the slot mark and the boss name; the team below.
   */
  import { resolve } from "$app/paths";
  import Team from "#lib/ui/components/Team.svelte";
  import SlotMarkTag from "#lib/ui/components/endgame-board/SlotMarkTag.svelte";
  import type { SlotMark } from "#lib/boards/board-pins.js";
  import { stygianSlotLabel } from "#lib/boards/slotLabels.js";
  import type { StygianBoardSlot } from "#lib/boards/stygian-board.js";
  import type { StygianAssignment } from "#lib/boards/solver.js";
  import { getEnemyAsset } from "#lib/utils.js";
  import type { Character, StygianEnemies } from "#lib/definitions.js";

  let {
    slot,
    enemy,
    assignment,
    mark,
    mapping,
  }: {
    slot: StygianBoardSlot;
    enemy: StygianEnemies[StygianBoardSlot] | undefined;
    assignment: StygianAssignment | undefined;
    /** "Your pick" / "Adjusted" and who moved in (ADR-0014). */
    mark?: SlotMark;
    mapping: Map<string, Character>;
  } = $props();

  let fieldName = $derived(enemy?.enemy_name ?? stygianSlotLabel[slot]);
</script>

<div class="field-art">
  {#if enemy?.asset}
    <img src={getEnemyAsset(enemy.asset)} alt="" class="art-glow" />
    <img src={getEnemyAsset(enemy.asset)} alt="" class="art-glow art-glow-mirror" />
    <img src={getEnemyAsset(enemy.asset)} alt="" class="art-img" />
  {/if}
  <span class="art-fade" aria-hidden="true"></span>
  <span class="field-pill">{stygianSlotLabel[slot]}</span>
  {#if mark?.state}
    <span class="field-mark"><SlotMarkTag {mark} /></span>
  {/if}
  <h2 class="field-name">
    {#if enemy}
      <a class="field-name-link" href={resolve(`tools/stygian/enemies/${enemy.id}`)}
        >{fieldName}</a
      >
    {:else}
      {fieldName}
    {/if}
  </h2>
</div>

<div class="field-team">
  {#if assignment}
    <Team
      team={assignment.team}
      {mapping}
      missingCharacters={assignment.missingCharacters}
      highlighted={mark?.movedIn ?? []}
    />
  {:else}
    <p class="panel-empty">No team available for this field</p>
  {/if}
</div>

<style>
  .field-art {
    position: relative;
    height: 11.25rem;
    overflow: hidden;
  }

  /* The art is a square emblem on a transparent background: the boss sits
     in roughly the middle 15–80% of it. Scale the square so the boss fills
     the band's height, centred on the boss rather than the image top. */
  .art-img {
    position: absolute;
    top: -24%;
    left: 50%;
    height: 165%;
    aspect-ratio: 1;
    transform: translateX(-50%);
    object-fit: contain;
    pointer-events: none;
  }

  /* Blurred, enlarged copies fill the band's sides with the art's colour.
     The art is lopsided (swirls on one side), so a mirrored second copy
     keeps the glow even on both sides. */
  .art-glow {
    position: absolute;
    inset: -30%;
    width: 160%;
    max-width: none; /* the global img cap would pin it to the left */
    height: 160%;
    object-fit: cover;
    filter: blur(28px) saturate(1.1);
    opacity: 0.22;
    pointer-events: none;
  }

  .art-glow-mirror {
    transform: scaleX(-1);
  }

  /* Fade the art into the card surface so the team reads on the card. */
  .art-fade {
    position: absolute;
    inset: 0;
    background: linear-gradient(
      to bottom,
      color-mix(in srgb, var(--background-color) 0%, transparent) 60%,
      var(--background-mid) 100%
    );
    pointer-events: none;
  }

  .field-pill {
    position: absolute;
    top: 0.75rem;
    left: 0.875rem;
    padding: 0.2rem 0.5rem;
    border-radius: 0.3rem;
    font-family: var(--font-display);
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--foreground-color);
    background: color-mix(in srgb, var(--background-color) 70%, transparent);
  }

  .field-mark {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
  }

  .field-name {
    position: absolute;
    left: 0.875rem;
    right: 0.875rem;
    bottom: 0.5rem;
    margin: 0;
    font-family: var(--font-display);
    font-size: 0.9375rem;
    font-weight: 600;
    line-height: 1.25;
    color: var(--foreground-color);
    text-shadow: 0 1px 6px rgb(0 0 0 / 0.65);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }

  .field-name-link {
    color: inherit;
    text-decoration: none;
  }

  .field-name-link:hover {
    text-decoration: underline;
    text-underline-offset: 0.18em;
  }

  .field-team {
    padding: 0.625rem 0.875rem 0;
  }

  .panel-empty {
    margin: 0;
    padding: 1.5rem 0;
    text-align: center;
    font-size: var(--text-xs);
    color: var(--foreground-mid);
  }
</style>
