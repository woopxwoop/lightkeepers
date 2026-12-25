<script lang="ts">
  /** One half or field: who is there, the team, and other teams for it. */
  import { fallback } from "../image.ts";
  import { iconOf } from "../live.ts";
  import type { Offer, People, Pins, Slot } from "./endgame.ts";
  import Team from "./Team.svelte";

  let {
    slot,
    people,
    enemies,
    busy,
    onuse,
  }: {
    slot: Slot;
    people: People;
    /** Whether the Abyss enemies show. */
    enemies: boolean;
    busy: boolean;
    onuse: (pins: Pins) => void;
  } = $props();

  const tray = $props.id();
  let open = $state(false);
  let others = $derived(slot.offers.filter((offer) => !offer.inUse).length);

  function use(offer: Offer) {
    open = false;
    onuse(offer.pins);
  }
</script>

{#snippet mark()}
  {#if slot.mark}
    <span class={["mark", slot.mark]}>{slot.mark === "pick" ? "Your pick" : "Adjusted"}</span>
  {/if}
{/snippet}

<article class={{ active: open || slot.mark === "pick" }}>
  {#if slot.boss}
    <div class="boss">
      {#if slot.boss.art}
        <img src={iconOf(slot.boss.art)} alt="" draggable="false" onerror={fallback} />
      {/if}
      <span class="fade"></span>
      <span class="field">{slot.label}</span>
      {@render mark()}
      <h2>{slot.boss.name}</h2>
    </div>
  {:else}
    <div class="head">
      <h2>{slot.label}</h2>
      {@render mark()}
    </div>
    {#if enemies && slot.chambers.length}
      <div class="chambers">
        {#each slot.chambers as chamber (chamber.label)}
          <div class="chamber">
            <div>
              {#each chamber.enemies as { name, icon }, i (i)}
                <img src={iconOf(icon)} alt={name} title={name} draggable="false" onerror={fallback} />
              {/each}
            </div>
            <span>{chamber.label}</span>
          </div>
        {/each}
      </div>
    {/if}
  {/if}

  <div class="seated">
    {#key slot.members.join()}
      <Team members={slot.members} missing={slot.missing} {people} ringed={slot.movedIn} />
    {/key}
  </div>

  <div class="foot">
    {#if slot.usage !== null}
      <span>{slot.usage.toFixed(0)}% usage{slot.boss ? "" : " in this half"}</span>
    {/if}
    {#if others > 0}
      <button
        class="toggle"
        aria-expanded={open}
        aria-controls={open ? tray : undefined}
        onclick={() => (open = !open)}
      >
        {open ? "Hide" : `Other teams · ${others}`}
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
    {/if}
  </div>

  {#if open}
    <div class="tray" id={tray} role="group" aria-label="Other teams for {slot.label}">
      {#each slot.offers as offer (offer.members.join())}
        <div class={["option", { used: offer.inUse }]}>
          <div class="row">
            <div class="who">
              {#if offer.best}
                <span class="best" role="img" aria-label="Best team" title="Best team">
                  <svg viewBox="0 0 24 24"
                    ><path
                      d="m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"
                    /></svg
                  >
                </span>
              {/if}
              <Team members={offer.members} missing={offer.missing} {people} />
            </div>
            {#if offer.inUse}
              <span class="use on">In use</span>
            {:else}
              <button class="use" disabled={busy} onclick={() => use(offer)}>Use</button>
            {/if}
          </div>
          {#if offer.changes.length}
            <p>Changes {offer.changes.join(" + ")}</p>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</article>

<style>
  article {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
    border-radius: 1rem;
    background: var(--raised);
    box-shadow: 0 0 0 1px rgb(255 255 255 / 0.14);
    transition: box-shadow 0.16s ease;
  }
  article.active {
    box-shadow: 0 0 0 2px var(--fg);
  }
  h2 {
    margin: 0;
    font-family: Plex, sans-serif;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 0.7143rem;
    min-height: 2.8571rem;
    padding: 1rem 1.1429rem 0;
  }
  .head h2 {
    font-size: 0.9286rem;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }
  .mark {
    padding: 2px 0.5714rem;
    border-radius: 999px;
    font: 600 0.8571rem/1.3 Plex, sans-serif;
    white-space: nowrap;
    background: rgb(8 8 10 / 0.7);
    box-shadow: inset 0 0 0 1px rgb(244 241 232 / 0.4);
  }
  .mark.pick {
    color: var(--ink);
    background: var(--fg);
  }
  .chambers {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5714rem;
    padding: 0.8571rem 1.1429rem 0;
  }
  .chamber {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.2857rem;
    min-width: 0;
    padding: 0.5714rem 0.2857rem 0.4286rem;
    border-radius: 0.7143rem;
    background: rgb(255 255 255 / 0.04);
  }
  .chamber div {
    display: flex;
    justify-content: center;
    gap: 0.2857rem;
    max-width: 100%;
  }
  .chamber img {
    width: 3.4286rem;
    height: 3.4286rem;
    min-width: 0;
    object-fit: contain;
  }
  .chamber span {
    font: 700 0.7857rem/1.4 Plex, sans-serif;
    letter-spacing: 0.1em;
    color: var(--mid);
  }
  .boss {
    position: relative;
    height: 14.8571rem;
    overflow: hidden;
  }
  /* The boss fills only the middle of its square emblem. */
  .boss img {
    position: absolute;
    top: -24%;
    left: 50%;
    height: 165%;
    aspect-ratio: 1;
    transform: translateX(-50%);
    object-fit: contain;
  }
  .fade {
    position: absolute;
    inset: 0;
    background: linear-gradient(to bottom, transparent 60%, var(--raised) 100%);
  }
  .field {
    position: absolute;
    top: 0.8571rem;
    left: 1rem;
    padding: 3px 0.5714rem;
    border-radius: 0.3571rem;
    font: 700 0.7857rem/1.4 Plex, sans-serif;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    background: rgb(8 8 10 / 0.7);
  }
  .boss .mark {
    position: absolute;
    top: 0.8571rem;
    right: 0.8571rem;
  }
  .boss h2 {
    position: absolute;
    inset: auto 1rem 0.5714rem;
    font-size: 1.0714rem;
    font-weight: 600;
    line-height: 1.25;
    text-shadow: 0 1px 0.4286rem rgb(0 0 0 / 0.65);
  }
  .seated {
    padding: 0.8571rem 1.1429rem 0;
  }
  .boss ~ .seated {
    padding: 0.7143rem 1rem 0;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 0.8571rem;
    min-height: 4rem;
    padding: 0.7143rem 0.7143rem 0.8571rem 1rem;
    font-size: 0.8571rem;
    white-space: nowrap;
    color: var(--mid);
  }
  .toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.4286rem;
    height: 2.4286rem;
    margin-left: auto;
    padding: 0 0.7143rem;
    border-radius: 0.5714rem;
    font-size: 0.8571rem;
    font-weight: 600;
    color: var(--fg);
    background: none;
  }
  .toggle:hover,
  .toggle[aria-expanded="true"] {
    background: rgb(255 255 255 / 0.08);
  }
  .toggle svg {
    width: 0.8571rem;
    stroke-width: 2.25;
    transition: transform 0.16s ease;
  }
  .toggle[aria-expanded="true"] svg {
    transform: rotate(180deg);
  }
  .tray {
    display: flex;
    flex-direction: column;
    gap: 0.2857rem;
    padding: 0.5714rem;
    border-top: 1px solid rgb(255 255 255 / 0.1);
    background: rgb(255 255 255 / 0.02);
  }
  .option {
    padding: 0.4286rem;
    border-radius: 0.7143rem;
  }
  .used {
    background: rgb(255 255 255 / 0.06);
  }
  .option p {
    margin-top: 0.4286rem;
    font-size: 0.8571rem;
    line-height: 1;
    color: var(--mid);
  }
  .row {
    display: flex;
    align-items: stretch;
    gap: 0.4286rem;
  }
  .who {
    position: relative;
    flex: 1;
    min-width: 0;
  }
  .best {
    position: absolute;
    top: -0.3571rem;
    left: -0.3571rem;
    z-index: 1;
    display: grid;
    place-items: center;
    width: 1.5714rem;
    height: 1.5714rem;
    border-radius: 50%;
    color: var(--ink);
    background: var(--fg);
    box-shadow: 0 0 0 2px var(--raised);
  }
  .best svg {
    width: 0.9286rem;
    fill: currentColor;
  }
  .use {
    display: grid;
    place-items: center;
    flex: none;
    width: 3.7143rem;
    height: auto;
    padding: 0;
    border-radius: 0.5714rem;
    font-size: 0.8571rem;
    font-weight: 600;
    color: var(--fg);
    background: var(--fill-hover);
  }
  button.use:not(:disabled):hover {
    background: rgb(255 255 255 / 0.18);
  }
  .use.on {
    color: var(--ink);
    background: var(--fg);
  }
</style>
