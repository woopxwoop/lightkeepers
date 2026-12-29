<script lang="ts">
  import CastPanel from "./CastPanel.svelte";
  import Emblem from "./Emblem.svelte";
  import { standing, type People, type Season } from "./endgame.ts";
  import StageView from "./StageView.svelte";

  let {
    seasons,
    people,
    hasRoster,
    when = $bindable(),
  }: { seasons: Season[]; people: People; hasRoster: boolean; when: string | undefined } = $props();

  let asked = $state<number>();
  let season = $derived(seasons.find((s) => s.when === when) ?? seasons[0]);
  let difficulty = $derived(
    season?.difficulties.find((d) => d.difficulty === (asked ?? season.difficulty)) ?? season?.difficulties[0],
  );
  /** The acts that always have the same boss, then those with several stages. */
  let bosses = $derived(difficulty?.acts.filter(({ stages }) => stages.length === 1 && stages[0]!.boss) ?? []);
  let acts = $derived(difficulty?.acts.filter((act) => !bosses.includes(act)) ?? []);
</script>

{#if !season || !difficulty}
  <p class="empty">No Theater season to show yet.</p>
{:else}
  <div class="pickers">
    <div class="picks seasons" role="group" aria-label="Season">
      {#each seasons as s (s.when)}
        <button aria-pressed={s === season} onclick={() => (when = s.when)}>
          {s.month}<small>{s.when === "now" ? "Now" : "Next"}</small>
        </button>
      {/each}
    </div>
    <div class="picks" role="group" aria-label="Difficulty">
      {#each season.difficulties as d (d.difficulty)}
        <button aria-pressed={d === difficulty} onclick={() => (asked = d.difficulty)}>
          {d.name}<small>{standing(d, hasRoster)}</small>
        </button>
      {/each}
    </div>
  </div>

  {#if hasRoster}
    {#key season.when}
      <CastPanel {difficulty} trials={season.trials} {people} onpick={(to) => (asked = to)} />
    {/key}
  {/if}

  {#if bosses.length}
    <section>
      <h2>Bosses</h2>
      <div class="bosses">
        {#each bosses as { act, enemyLevel, stages } (act)}
          <div class="boss">
            <StageView stage={stages[0]!} large part="enemies" />
            <div>
              <small>Act {act} · Lv. {enemyLevel}</small>
              <strong>{stages[0]!.boss}</strong>
              <StageView stage={stages[0]!} part="hints" />
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/if}

  {#if acts.length}
    <section>
      <h2>Other acts</h2>
      <div class="acts">
        {#each acts as { act, enemyLevel, stages } (act)}
          <div class="act">
            <div class="number"><strong>{act}</strong><small>Lv. {enemyLevel}</small></div>
            <div class="stages">
              {#each stages as stage, i (i)}
                <div class="stage">
                  <StageView {stage} part="enemies" />
                  <StageView {stage} part="hints" />
                </div>
              {/each}
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/if}

  {#if difficulty.arcana.length}
    <section>
      <h2>Arcana Challenges</h2>
      <div class="bosses">
        {#each difficulty.arcana as fight, i (i)}
          <div class="fight">
            <p>
              <!-- Every fight has the same name, so its hazard is the title. -->
              <strong>
                {#if fight.hazard === "HP"}
                  Constant HP loss
                {:else if fight.hazard}
                  <Emblem element={fight.hazard} />{fight.hazard} bursts
                {:else}
                  {fight.boss}
                {/if}
              </strong>
              <small>Lv. {fight.enemyLevel}</small>
            </p>
            <StageView stage={fight} large part="enemies" />
            <StageView stage={fight} part="hints" />
          </div>
        {/each}
      </div>
    </section>
  {/if}
{/if}

<style>
  .pickers {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5714rem;
  }
  .picks {
    display: flex;
    flex: 0 1 43.4286rem;
    gap: 3px;
    padding: 3px;
    border-radius: 0.5rem;
    background: var(--control-fill);
  }
  .seasons {
    flex-basis: 17.1429rem;
  }
  .picks button {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    height: auto;
    padding: 0.4286rem;
    border-radius: 0.3571rem;
    font: 600 0.9286rem/1.5 Plex, sans-serif;
    color: var(--foreground-mid);
    background: none;
  }
  .picks small {
    font-size: 0.8571rem;
    color: inherit;
    opacity: 0.8;
  }
  .picks button:hover {
    color: var(--foreground-color);
    background: var(--control-fill-hover);
  }
  .picks button[aria-pressed="true"] {
    color: var(--background-color);
    background: var(--display-color);
  }
  small {
    font-size: 0.7857rem;
    font-weight: 500;
    color: var(--foreground-mid);
  }
  .bosses {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(20.5714rem, 100%), 1fr));
    gap: 0.5714rem;
    margin-top: 0.8571rem;
  }
  .boss {
    display: flex;
    align-items: center;
    gap: 0.8571rem;
    padding: 0.8571rem;
    border-radius: 0.5rem;
    background: var(--surface-quiet);
  }
  .boss > :global(.enemies) {
    flex: 0 0 4rem;
  }
  .boss > div {
    display: flex;
    flex-direction: column;
    gap: 0.2857rem;
    min-width: 0;
  }
  .bosses strong {
    display: flex;
    align-items: center;
    gap: 0.4286rem;
    font-size: 1.0714rem;
    line-height: 1.25;
  }
  .acts {
    display: flex;
    flex-direction: column;
    gap: 0.5714rem;
    margin-top: 0.8571rem;
  }
  .act {
    display: flex;
    gap: 0.8571rem;
  }
  .number {
    display: flex;
    flex: none;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 3.2857rem;
  }
  .number strong {
    font: 600 1.5714rem/1.2 Plex, sans-serif;
    color: var(--display-color);
  }
  .stages {
    display: grid;
    flex: 1;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5714rem;
    min-width: 0;
  }
  .stage,
  .fight {
    display: flex;
    flex-direction: column;
    gap: 0.5714rem;
    min-width: 0;
    padding: 0.7143rem 0.8571rem;
    border-radius: 0.5rem;
    background: var(--surface-quiet);
  }
  .stage > :global(.hints) {
    margin-top: auto;
  }
  .fight p {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  @media (max-width: 760px) {
    .stages {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
