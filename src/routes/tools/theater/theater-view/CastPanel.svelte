<script lang="ts">
  /** Can you enter, what's the cheapest way in, and who your cast is. */
  import type { CharacterOwned } from "#lib/definitions.js";
  import type { TheaterDifficultyReadiness } from "#lib/roster/theater-readiness.js";
  import {
    difficultyName,
    levelOf,
    type EntrySteps,
  } from "#lib/roster/theater-view.js";
  import type { TheaterSeason } from "#lib/types/theater.js";
  import Button from "#lib/ui/components/Button.svelte";
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import CastMeter from "./CastMeter.svelte";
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

  let expanded = $state(false);
  let guestIds = $derived(new Set(season.guests.map((c) => c.game_id)));
  let trials = $derived(season.openers.length);
  const byLevel = (characters: CharacterOwned[]) =>
    characters.toSorted((a, b) => levelOf(b) - levelOf(a));
  let unset = $derived(new Set(difficulty.levelUnknown));
  let leveled = $derived(
    byLevel(difficulty.ready.filter((c) => !unset.has(c))),
  );
  let ready = $derived([...leveled, ...difficulty.levelUnknown]);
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
    <div class="count">
      <h2 class="section-title" id="cast-title">Your cast</h2>
      <p class="numbers">
        <strong>{trials + ready.length}</strong> ready
        {#if difficulty.friendFills}
          <span class="status enough">Borrow 1 to enter</span>
        {:else if difficulty.missing > 0}
          <span class="status short">{difficulty.missing} more to enter</span>
        {/if}
      </p>
      <CastMeter
        {trials}
        ready={trials + ready.length}
        required={trials + difficulty.required}
        limit={trials + difficulty.limit}
        friendFills={difficulty.friendFills}
      />
      <p class="meta-sub">
        {trials} trial{#if ready.length < difficulty.limit && !difficulty.friendFills}&nbsp;·
          1 can be borrowed{/if}
      </p>
    </div>

    {#if steps.levelCount > 0}
      <div class="step">
        <h3>
          {difficulty.friendFills ? "Or level up" : "Level up"}
          {steps.levelCount}{#if options.length > steps.levelCount}&nbsp;of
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
        <h3>
          {steps.levelCount > 0
            ? "Then get"
            : difficulty.friendFills
              ? "Or get"
              : "Get"}
        </h3>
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
      {#each leveled as character (character.game_id)}
        <CastTile
          {character}
          tag={tagOf(character)}
          note="Lv. {levelOf(character)}"
        />
      {/each}
    </ul>
    {#if difficulty.levelUnknown.length > 0}
      <h3>Level not set</h3>
      <ul class="tiles">
        {#each difficulty.levelUnknown as character (character.game_id)}
          <CastTile {character} tag={tagOf(character)} />
        {/each}
      </ul>
    {/if}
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
  {/if}

  <div class="foot">
    {#if !expanded}
      <div class="strip" aria-hidden="true">
        {#each [...ready, ...season.openers] as character (character.game_id)}
          <span
            ><CharacterIcon {character} iconStyle="enka" loading="lazy" /></span
          >
        {/each}
      </div>
      {#if difficulty.levelUnknown.length > 0}
        <span class="meta-sub"
          >{difficulty.levelUnknown.length} assumed leveled</span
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
    flex: 1 1 18rem;
    max-width: 36rem;
  }

  .numbers {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    margin-bottom: 0.4rem;
    font-size: var(--text-md);
    font-weight: 600;
  }

  .numbers strong {
    font-family: var(--font-display);
    font-size: 2.6rem;
    font-weight: 600;
    line-height: 1.2;
    color: var(--display-color);
  }

  .status {
    margin-left: auto;
  }

  .enough {
    color: var(--gain-strong);
  }

  .short {
    color: var(--fix-strong);
  }

  .step {
    padding-left: var(--space-4);
    border-left: 1px solid var(--board-border-subtle);
  }

  .step strong {
    font-family: var(--font-display);
    font-size: 1.35rem;
    color: var(--display-color);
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

  /* One row: portraits that don't fit wrap out of sight. */
  .strip {
    --size: 2.5rem;
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 0.3rem;
    min-width: 0;
    height: var(--size);
    overflow: hidden;
  }

  .strip > span {
    flex: 0 0 var(--size);
    height: var(--size);
    overflow: hidden;
    border-radius: var(--radius-md);
    background: var(--control-fill);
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
