<script lang="ts">
  /** Can you enter, what's the cheapest way in, and who your cast is. */
  import type { CharacterOwned } from "#lib/definitions.js";
  import {
    BORROWED,
    type TheaterDifficultyReadiness,
  } from "#lib/roster/theater-readiness.js";
  import {
    castCount,
    difficultyName,
    levelOf,
    type EntrySteps,
  } from "#lib/roster/theater-view.js";
  import type { TheaterSeason } from "#lib/types/theater.js";
  import Button from "#lib/ui/components/Button.svelte";
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import CastTile from "./CastTile.svelte";

  let {
    season,
    difficulty,
    steps,
    onpick,
  }: {
    season: TheaterSeason;
    difficulty: TheaterDifficultyReadiness<CharacterOwned>;
    steps: EntrySteps<CharacterOwned>;
    onpick: (difficulty: number) => void;
  } = $props();

  /** Equally close characters to offer; never fewer than must be leveled. */
  const SHOWN_OPTIONS = 6;

  /** More portraits than this wrap; one row would shrink them to dots. */
  const ONE_ROW = 24;

  let expanded = $state(false);
  let count = $derived(castCount(season, difficulty));
  let room = $derived(count.limit - count.have);
  let guestIds = $derived(new Set(season.guests.map((c) => c.game_id)));
  const byLevel = (characters: CharacterOwned[]) =>
    characters.toSorted((a, b) => levelOf(b) - levelOf(a));
  let ready = $derived(byLevel(difficulty.ready));
  let options = $derived(
    steps.levelOptions.slice(0, Math.max(SHOWN_OPTIONS, steps.levelCount)),
  );
  const tagOf = (c: CharacterOwned) =>
    guestIds.has(c.game_id) ? "Guest" : undefined;
  const levelNote = (c: CharacterOwned) =>
    `${levelOf(c)} → ${difficulty.minLevel}`;
</script>

<section class="panel" aria-labelledby="cast-title">
  <div class="top">
    <div>
      <h2 class="section-title" id="cast-title">Your cast</h2>
      <p class="count">
        <strong>{count.have}</strong> <span>/ {count.needed}</span>
      </p>
      {#if count.missing > 0}
        <p class="status short">{count.missing} more to enter</p>
      {:else}
        <p class="status ok">
          Ready&nbsp;· {room > 0 ? `room for ${room} more` : "full cast"}
        </p>
      {/if}
      <ul class="makeup">
        <li>
          <strong>{count.yours}</strong>
          {#if ready.length > count.yours}of {ready.length}{/if} yours
        </li>
        <li><strong>{season.openers.length}</strong> trial</li>
        <li><strong>{BORROWED}</strong> friend's</li>
      </ul>
    </div>

    {#if steps.levelCount > 0}
      <div class="step">
        <h3>
          Level up {steps.levelCount}{#if options.length > steps.levelCount}&nbsp;of
            these{/if}
        </h3>
        <ul class="options">
          {#each options as character (character.game_id)}
            <CastTile {character} note={levelNote(character)} />
          {/each}
        </ul>
      </div>
    {/if}
    {#if steps.newCharacters > 0}
      <div class="step">
        <h3>{steps.levelCount > 0 ? "Then get" : "Get"}</h3>
        <p>
          <strong>{steps.newCharacters}</strong> new {steps.newCharacters === 1
            ? "character"
            : "characters"}
        </p>
      </div>
    {/if}
    {#if steps.easier}
      {@const { difficulty: easier, levels } = steps.easier}
      <div class="step">
        <h3>Easier to reach</h3>
        <p>
          <button class="text-link" type="button" onclick={() => onpick(easier)}
            >{difficultyName(easier)}</button
          >, by leveling {levels}
        </p>
      </div>
    {/if}
  </div>

  {#if expanded}
    <ul class="tiles">
      {#each season.openers as character (character.game_id)}
        <CastTile {character} tag="Trial" />
      {/each}
      {#each ready as character (character.game_id)}
        <CastTile
          {character}
          tag={tagOf(character)}
          note="Lv. {levelOf(character)}"
        />
      {/each}
    </ul>
    {#if difficulty.belowLevel.length > 0}
      <h3>Level to {difficulty.minLevel}</h3>
      <ul class="tiles">
        {#each byLevel(difficulty.belowLevel) as character (character.game_id)}
          <CastTile
            {character}
            tag={tagOf(character)}
            note={levelNote(character)}
            muted
          />
        {/each}
      </ul>
    {/if}
    {#if difficulty.levelUnknown.length > 0}
      <h3>Level not set</h3>
      <ul class="tiles">
        {#each difficulty.levelUnknown as character (character.game_id)}
          <CastTile {character} tag={tagOf(character)} muted />
        {/each}
      </ul>
    {/if}
  {/if}

  <div class="foot">
    {#if !expanded}
      <div
        class="strip"
        class:many={season.openers.length + ready.length > ONE_ROW}
        aria-hidden="true"
      >
        {#each [...season.openers, ...ready] as character (character.game_id)}
          <span
            ><CharacterIcon {character} iconStyle="enka" loading="lazy" /></span
          >
        {/each}
      </div>
      {#if difficulty.levelUnknown.length > 0}
        <span class="meta-sub"
          >{difficulty.levelUnknown.length} without a level</span
        >
      {/if}
    {/if}
    <Button aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
      {expanded ? "Hide cast" : "See cast"}
    </Button>
  </div>
</section>

<style>
  .panel {
    padding: var(--space-4);
    border: 1px solid var(--board-border-subtle);
    border-radius: var(--radius-lg);
    background: var(--surface-raised);
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4) var(--space-8);
  }

  .count {
    font-family: var(--font-display);
    font-size: 1.25rem;
    color: var(--foreground-mid);
  }

  .count strong {
    font-size: 2.6rem;
    font-weight: 600;
    line-height: 1.2;
    color: var(--foreground-color);
  }

  .status {
    font-size: var(--text-md);
    font-weight: 600;
    white-space: nowrap;
  }

  .short {
    color: var(--fix-strong);
  }

  .ok {
    color: var(--gain-strong);
  }

  .makeup {
    display: flex;
    gap: var(--space-3);
    margin-top: 0.4rem;
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .makeup strong {
    color: var(--foreground-color);
  }

  .step {
    padding-left: var(--space-4);
    border-left: 1px solid var(--board-border-subtle);
  }

  .step strong {
    font-family: var(--font-display);
    font-size: 1.35rem;
  }

  h3 {
    margin-bottom: var(--space-2);
    font-size: var(--text-sm);
    font-weight: 600;
    color: var(--foreground-mid);
  }

  .options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .options > :global(li) {
    width: 4.25rem;
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(5.25rem, 1fr));
    gap: var(--space-3) var(--space-2);
  }

  .tiles,
  .foot {
    margin-top: var(--space-4);
    padding-top: var(--space-4);
    border-top: 1px solid var(--board-border-subtle);
  }

  h3 + .tiles {
    margin-top: 0;
    padding-top: 0;
    border-top: 0;
  }

  .tiles + h3 {
    margin-top: var(--space-4);
  }

  .foot {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-3);
  }

  /* One row on wide screens: a big cast shrinks to fit. Phones wrap. */
  .strip {
    display: flex;
    flex: 1;
    gap: 0.3rem;
    min-width: 0;
  }

  .strip > span {
    flex: 0 1 2.75rem;
    aspect-ratio: 1;
    min-width: 0;
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--control-fill);
  }

  .strip.many {
    flex-wrap: wrap;
  }

  .strip.many > span {
    flex: 0 0 1.9rem;
  }

  /* The steps wrap here, which would strand their dividers. */
  @media (max-width: 1000px) {
    .step {
      padding-left: 0;
      border-left: 0;
    }
  }

  @media (max-width: 640px) {
    .step {
      flex-basis: 100%;
    }

    .foot {
      flex-wrap: wrap;
    }

    .strip {
      flex-basis: 100%;
      flex-wrap: wrap;
    }

    .strip > span {
      flex: 0 0 1.9rem;
    }

    .foot > :global(.btn) {
      flex: 1;
      min-height: 2.75rem;
    }

    .tiles {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }
</style>
