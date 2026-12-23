<script lang="ts">
  import type { Board, Mode, People } from "./endgame.ts";
  import { teams } from "./endgame.svelte.ts";
  import SlotCard from "./SlotCard.svelte";

  let { mode, board, people }: { mode: Mode; board: Board; people: People } = $props();

  let enemies = $state(true);
  let busy = $derived(teams.state.busy[mode]);
</script>

{#if !board.slots}
  <p class="empty">No viable clears for your roster right now.</p>
{:else}
  <div class="head">
    <h2>{board.changed ? "Your board" : board.predicted ? "Predicted board" : "Best board"}</h2>
    {#if teams.state.stuck === mode}
      <p class="error" role="alert">Couldn't change teams. Try again.</p>
    {/if}
    <span class="actions">
      {#if board.changed}
        <button disabled={busy} onclick={() => teams.use({ mode, pins: {} })}>Reset</button>
      {/if}
      {#if mode === "abyss"}
        <button class="enemies" aria-expanded={enemies} onclick={() => (enemies = !enemies)}>
          Enemies
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
        </button>
      {/if}
    </span>
  </div>

  {#if board.predicted}
    <p class="note"><strong>No usage data yet.</strong> Predicted from similar past Abysses.</p>
  {/if}

  <div class={["slots", mode, { busy }]} aria-busy={busy}>
    {#each board.slots as slot (slot.slot)}
      <SlotCard {slot} {people} {enemies} {busy} onuse={(pins) => teams.use({ mode, pins })} />
    {/each}
  </div>

  {#if board.closest}
    <p class="closest">
      {mode === "abyss"
        ? "No floor 12 clears for your roster. These teams are the closest."
        : "Your roster can't fill every field. Missing characters are marked."}
    </p>
  {/if}
{/if}

<style>
  .head {
    display: flex;
    align-items: center;
    gap: 0.8571rem;
    min-height: 2rem;
  }
  h2 {
    margin: 0;
    font: 600 0.8571rem/1.4 Plex, sans-serif;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .actions {
    display: flex;
    gap: 0.5714rem;
    margin-left: auto;
  }
  button {
    display: inline-flex;
    align-items: center;
    gap: 0.4286rem;
    height: 2rem;
    padding: 0 0.7143rem;
    border-radius: 0.5rem;
    font: 500 0.8571rem/1 Plex, sans-serif;
    color: var(--fg);
    background: var(--fill-hover);
  }
  .enemies {
    color: var(--mid);
    background: var(--fill);
  }
  button:not(:disabled):hover {
    color: var(--fg);
    background: rgb(255 255 255 / 0.16);
  }
  svg {
    width: 1rem;
    stroke-width: 2.25;
    transition: transform 0.16s ease;
  }
  [aria-expanded="true"] svg {
    transform: rotate(180deg);
  }
  .note {
    padding: 0.5714rem 0.8571rem;
    border-radius: 0.5rem;
    background: var(--fill);
    font-size: 0.9286rem;
  }
  .slots {
    display: grid;
    gap: 0.8571rem;
    align-items: start;
    transition: opacity 0.16s ease;
  }
  .slots.busy {
    opacity: 0.6;
  }
  @media (min-width: 761px) {
    .abyss {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .stygian {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
  .closest {
    text-align: center;
    font-size: 0.8571rem;
    color: var(--mid);
  }
</style>
