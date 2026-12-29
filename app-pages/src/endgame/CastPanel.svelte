<script lang="ts">
  /** Can you enter, what's the cheapest way in, and who your cast is. */
  import { fallback } from "../image.ts";
  import { iconOf } from "../live.ts";
  import CastTile from "./CastTile.svelte";
  import type { Difficulty, Member, People } from "./endgame.ts";

  let {
    difficulty,
    trials,
    people,
    onpick,
  }: {
    difficulty: Difficulty;
    trials: string[];
    people: People;
    onpick: (difficulty: number) => void;
  } = $props();

  /** Equally close characters to offer; never fewer than must be leveled. */
  const SHOWN = 6;

  let expanded = $state(false);
  let { cast, steps, count, required, limit, minLevel, missing, friendFills } = $derived(difficulty);
  let easier = $derived(steps.easier);
  let leveled = $derived(cast.ready.filter(({ level }) => level !== null));
  let unset = $derived(cast.ready.filter(({ level }) => level === null));
  let options = $derived(steps.levelOptions.slice(0, Math.max(SHOWN, steps.levelCount)));
  let short = $derived(missing > 0 && !friendFills);
</script>

{#snippet tiles(members: Member[], note: (level: number) => string, muted = false)}
  {#each members as { id, level, guest } (id)}
    <CastTile
      person={people[id]!}
      tag={guest ? "Guest" : undefined}
      note={level === null ? undefined : note(level)}
      {muted}
    />
  {/each}
{/snippet}

<section>
  <div class="top">
    <div class="count">
      <h2>Your cast</h2>
      <p class="numbers">
        <strong>{count}</strong> ready
        {#if friendFills}
          <span class="enough">Borrow 1 to enter</span>
        {:else if short}
          <span class="less">{missing} more to enter</span>
        {/if}
      </p>
      <div class={["meter", { short }]} role="img" aria-label="{count} ready, {required} to enter, {limit} max">
        <div class="bar">
          {#each { length: limit } as _, i (i)}
            <span class={{ filled: i < count, trial: i < trials.length, friend: i === count }}></span>
          {/each}
        </div>
        <div class="marks">
          <span class="enter" style:right="{100 - (100 * required) / limit}%">{required} to enter</span>
          <span class="max">{limit} max</span>
        </div>
      </div>
      <small>{trials.length} trial{count < limit && !friendFills ? " · 1 can be borrowed" : ""}</small>
    </div>

    {#if steps.levelCount > 0}
      <div class="step">
        <h3>
          {friendFills ? "Or level up" : "Level up"}
          {steps.levelCount}{options.length > steps.levelCount ? " of these" : ""}
        </h3>
        <div class="options">
          {#each options as { id, level } (id)}
            <CastTile person={people[id]!} note="{level} → {minLevel}" />
          {/each}
        </div>
      </div>
    {/if}
    {#if steps.newCharacters > 0}
      <div class="step">
        <h3>{steps.levelCount > 0 ? "Then get" : friendFills ? "Or get" : "Get"}</h3>
        <p><strong>{steps.newCharacters}</strong> new {steps.newCharacters === 1 ? "character" : "characters"}</p>
      </div>
    {/if}
    {#if easier}
      <div class="step">
        <h3>Easier to reach</h3>
        <p>
          <button class="link" onclick={() => onpick(easier!.difficulty)}>{easier.name}</button>, by leveling
          {easier.levels}
        </p>
      </div>
    {/if}
  </div>

  {#if expanded}
    <div class="tiles">
      {#each trials as id (id)}
        <CastTile person={people[id]!} tag="Trial" />
      {/each}
      {@render tiles(leveled, (level) => `Lv. ${level}`)}
    </div>
    {#if unset.length}
      <h3>Level not set</h3>
      <div class="tiles">{@render tiles(unset, String)}</div>
    {/if}
    {#if cast.below.length}
      <h3>Level to {minLevel}</h3>
      <div class="tiles">{@render tiles(cast.below, (level) => `${level} → ${minLevel}`, true)}</div>
    {/if}
  {/if}

  <div class="foot">
    {#if !expanded}
      <div class="strip" aria-hidden="true">
        {#each [...cast.ready.map(({ id }) => id), ...trials] as id (id)}
          <img src={iconOf(people[id]!.icon)} alt="" draggable="false" onerror={fallback} />
        {/each}
      </div>
      {#if unset.length}<small>{unset.length} assumed leveled</small>{/if}
    {/if}
    <button class="see" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
      {expanded ? "Hide cast" : "See cast"}
    </button>
  </div>
</section>

<style>
  .top {
    display: flex;
    flex-wrap: wrap;
    gap: 1.1429rem 3.4286rem;
  }
  .count {
    flex: 1 1 20.5714rem;
    max-width: 41.1429rem;
  }
  .numbers {
    display: flex;
    align-items: baseline;
    gap: 0.5714rem;
    margin-bottom: 0.4286rem;
    font-size: 1rem;
    font-weight: 600;
  }
  .numbers strong {
    font: 600 3rem/1.2 Plex, sans-serif;
    color: var(--display-color);
  }
  .numbers span {
    margin-left: auto;
  }
  .enough {
    color: var(--gain-strong);
  }
  .less {
    color: var(--fix-strong);
  }
  .meter {
    --meter: var(--gain-strong);
  }
  .meter.short {
    --meter: var(--fix-strong);
  }
  .bar {
    display: flex;
    gap: 3px;
  }
  .bar span {
    flex: 1;
    height: 0.7143rem;
    border-radius: 3px;
    background: var(--control-fill-hover);
  }
  .bar .filled {
    background: var(--meter);
  }
  .bar .trial {
    background: color-mix(in srgb, var(--meter) 45%, var(--surface-inset));
  }
  .bar .friend {
    border: 1.5px solid var(--meter);
    background: none;
  }
  .marks {
    position: relative;
    height: 2.2857rem;
    margin-top: 3px;
  }
  /* Each ends under the segment it names, with a tick up to it. */
  .marks span {
    position: absolute;
    top: 0;
    padding-top: 0.7143rem;
    font-size: 0.9286rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .marks .max {
    right: 0;
  }
  .marks .enter {
    padding-right: 1.1429rem;
  }
  .marks span::before {
    content: "";
    position: absolute;
    top: 0;
    right: 0;
    width: 2px;
    height: 0.5714rem;
    background: var(--display-color);
  }
  small {
    font-size: 0.7857rem;
    font-weight: 500;
    color: var(--foreground-mid);
  }
  .step {
    padding-left: 1.1429rem;
    border-left: 1px solid var(--board-border-subtle);
  }
  .step strong {
    font: 600 1.5714rem/1.4 Plex, sans-serif;
    color: var(--display-color);
  }
  h3 {
    margin: 0 0 0.5714rem;
    font-size: 0.9286rem;
    font-weight: 600;
    color: var(--foreground-mid);
  }
  .options {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5714rem;
  }
  .options > :global(.tile) {
    width: 4.8571rem;
  }
  .link {
    height: auto;
    padding: 0;
    background: none;
    font-size: inherit;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(6rem, 1fr));
    gap: 0.8571rem 0.5714rem;
  }
  .tiles,
  .foot {
    margin-top: 1.1429rem;
    padding-top: 1.1429rem;
    border-top: 1px solid var(--board-border-subtle);
  }
  h3 + .tiles {
    margin-top: 0;
    padding-top: 0;
    border-top: 0;
  }
  .tiles + h3 {
    margin-top: 1.1429rem;
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.8571rem;
  }
  /* One row: portraits that don't fit wrap out of sight. */
  .strip {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 0.3571rem;
    min-width: 0;
    height: 2.8571rem;
    overflow: hidden;
  }
  .strip img {
    flex: none;
    width: 2.8571rem;
    height: 2.8571rem;
    object-fit: contain;
    border-radius: 0.5rem;
    background: var(--control-fill);
  }
  .see {
    height: 2.5714rem;
    padding: 0 0.8571rem;
    border-radius: 0.6429rem;
    font-size: 0.9286rem;
    background: var(--control-fill);
  }
  .see:hover {
    background: var(--control-fill-hover);
  }
</style>
