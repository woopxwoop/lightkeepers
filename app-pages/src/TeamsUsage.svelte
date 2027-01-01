<script lang="ts">
  import { bossClearsView, teamHistory, usageHeadline } from "#lib/characters/character-analytics-view.js";
  import { EMOTE_PACK } from "#lib/characters/emote-pack.js";
  import { characterHeadshotUrl } from "#lib/characters/emotes.js";
  import type { CharacterAnalyticsMode } from "#lib/definitions.js";
  import UsageSeriesChart from "#lib/ui/components/UsageSeriesChart.svelte";
  import UsageStats from "#lib/ui/components/character/analytics-panel/UsageStats.svelte";
  import BossClears from "#lib/ui/components/character/analytics-panel/BossClears.svelte";
  import { fallback } from "./image.ts";
  import { people } from "./people.svelte.ts";
  import Hint from "./Hint.svelte";
  import Tip from "./Tip.svelte";

  let { id, name, mode = $bindable() }: { id: string; name: string; mode: CharacterAnalyticsMode } = $props();

  const modes = [
    { value: "stygian", label: "Stygian" },
    { value: "abyss", label: "Abyss" },
  ] as const;
  let read = $derived(people.analytics[mode]);
  let state = $derived(read.states[id]);
  $effect(() => read.want(id));

  let data = $derived(state?.data?.value);
  let headline = $derived(usageHeadline(data?.usage ?? []));
  let history = $derived(data && teamHistory(data.teams, data.usage, data.nameId));
  let bosses = $derived(data?.mode === "stygian" && bossClearsView(data.bossClears ?? []));
  let roster = $derived(people.state.data);
  let members = $derived(new Map(roster?.characters.map((c) => [c.id, c])));
</script>

<div class="usage">
  <div class="columns">
    <div class="trend">
      <div class="heading">
        <h2>{name}</h2>
        <div class="modes" role="group" aria-label="Teams from">
          {#each modes as { value, label } (value)}
            <button aria-pressed={mode === value} onclick={() => (mode = value)}>{label}</button>
          {/each}
        </div>
      </div>

      {#if data && headline}
        <UsageStats {headline} compact />
        {#key data}
          <UsageSeriesChart points={data.usage} detailed>
            {#snippet tooltip(dot, version, usage, ownership)}
              {#key version}
                <Tip
                  id="usage-tip"
                  row={dot}
                  title={version}
                  lines={[`Usage ${usage}`, `Ownership ${ownership}`]}
                />
              {/key}
            {/snippet}
          </UsageSeriesChart>
        {/key}
      {:else if state?.data}
        <p>No usage history for {name} yet.</p>
      {:else if state?.failed && !state.loading}
        <p>Could not load usage history right now.</p>
        <button onclick={() => read.want(id)}>Try again</button>
      {:else}
        <p role="status">Loading usage history…</p>
      {/if}
    </div>

    {#if history?.rows.length}
      <section class="history">
        <h3>
          Teammates, last {history.versions.length}
          {history.versions.length === 1 ? "version" : "versions"}
        </h3>
        <table>
          <thead>
            <tr>
              <th><span class="sr-only">Teammates</span></th>
              {#each history.versions as version (version.version_number)}
                <th scope="col">{version.label}</th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each history.rows as { key, teammates, cells } (key)}
              <tr>
                <th scope="row">
                  <div class="mates">
                    {#each teammates as mate, i (i)}
                      {#if mate}
                        {@const member = members.get(mate)}
                        {@const unowned = roster?.hasRoster && !member?.owned}
                        <Hint title={member?.name ?? mate} lines={unowned ? ["Not in your roster"] : []}>
                          <img
                            class:unowned
                            src={member?.icon ?? characterHeadshotUrl(EMOTE_PACK, mate)}
                            alt={member?.name ?? mate}
                            draggable="false"
                            onerror={fallback}
                          />
                        </Hint>
                      {:else}
                        <span></span>
                      {/if}
                    {/each}
                  </div>
                </th>
                {#each cells as rate, i (i)}
                  {#if rate === null}
                    <td class="missing" aria-label="not in top teams">—</td>
                  {:else}
                    <td class="heat-{Math.min(8, Math.floor(rate / 5))}">
                      {rate.toFixed(1)}<span class="sr-only">%</span>
                    </td>
                  {/if}
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </section>
    {/if}
  </div>
  {#if bosses && bosses.allTime.length}
    {#key id}<BossClears {bosses} characterName={name} />{/key}
  {/if}
</div>

<style>
  .usage {
    --space-1: 0.286rem;
    --space-2: 0.571rem;
    --space-3: 0.857rem;
    --space-4: 1.143rem;
    --space-6: 1.5rem;
    --text-xs: 0.857rem;
    --text-sm: 1rem;
    --font-body: Manrope, sans-serif;
    --font-display: Plex, sans-serif;
    --radius-md: 0.714rem;
    --radius-sm: 0.43rem;
    padding: 0.86rem 1.143rem 1.143rem;
  }
  .columns {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.12fr);
    gap: 2.286rem;
  }
  .heading {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    margin-bottom: var(--space-4);
  }
  h2 {
    margin: 0;
    font:
      600 1.857rem/1.2 Plex,
      sans-serif;
    color: var(--display-color);
  }
  .modes {
    display: flex;
    padding: var(--space-1);
    background: var(--control-fill);
    border-radius: 0.86rem;
  }
  .modes button {
    height: 2.14rem;
    padding: 0 1rem;
    font-weight: 600;
    background: transparent;
    color: var(--foreground-mid);
  }
  .modes button:hover {
    background: var(--control-fill-hover);
  }
  .modes button[aria-pressed="true"] {
    background: var(--display-color);
    color: var(--display-ink);
  }
  p {
    margin-bottom: 1rem;
    color: var(--foreground-quiet);
  }
  .trend :global(svg) {
    stroke: none;
  }
  .trend :global(.baseline) {
    stroke: var(--foreground-mid);
    stroke-width: 1.5;
  }
  :global(.game) .usage {
    --space-6: 0.5rem;
  }
  :global(.game) .trend :global(.stats) {
    margin-bottom: 0.35rem;
  }
  .trend :global(.tick) {
    font-weight: 700;
  }
  .history {
    --face: 3rem;
    padding-top: 0.5rem;
  }
  h3,
  .usage :global(.analytics-block h2) {
    margin: 0;
    font:
      600 1.143rem/1.35 Plex,
      sans-serif;
  }
  table {
    width: calc(100% + 0.8rem);
    margin: 0.35rem -0.4rem 0;
    border-spacing: 0.4rem;
    font-size: var(--text-xs);
  }
  th,
  td {
    padding: 0;
  }
  thead th {
    font-weight: 500;
    color: var(--foreground-mid);
  }
  thead th:last-child {
    font-weight: 700;
    color: var(--foreground-color);
  }
  tbody th {
    width: 1%;
  }
  .mates {
    display: flex;
    gap: 0.3rem;
    width: max-content;
    padding-right: 0.4rem;
  }
  .mates img,
  .mates span {
    width: var(--face);
    height: var(--face);
    border-radius: 0.6rem;
    background: var(--control-fill);
  }
  .unowned {
    opacity: 0.45;
    filter: grayscale(0.6);
  }
  td {
    text-align: center;
    font-weight: 700;
    border-radius: 0.45rem;
    background: color-mix(in srgb, var(--data-1) var(--fill), transparent);
    color: var(--background-color);
  }
  .missing {
    background: none;
    color: var(--foreground-quiet);
    opacity: 0.45;
  }
  .heat-0 {
    --fill: 16%;
  }
  .heat-1 {
    --fill: 26%;
  }
  .heat-2 {
    --fill: 36%;
  }
  .heat-3 {
    --fill: 46%;
  }
  .heat-4 {
    --fill: 56%;
  }
  .heat-5 {
    --fill: 66%;
  }
  .heat-6 {
    --fill: 76%;
  }
  .heat-7,
  .heat-8 {
    --fill: 85%;
  }
  .heat-0,
  .heat-1,
  .heat-2,
  .heat-3 {
    color: var(--foreground-color);
  }
  /* Keep the window's setup checklist styles out of the site's boss lists. */
  .usage :global(ol) {
    gap: var(--space-2);
  }
  .usage :global(li) {
    color: var(--foreground-color);
    gap: 0;
  }
  .usage :global(li.boss) {
    gap: var(--space-3);
  }
  .usage :global(li > span) {
    display: block;
    place-items: normal;
    height: auto;
    border-radius: 0;
    background: transparent;
    font-weight: inherit;
  }
  .usage :global(li > span.now-body),
  .usage :global(li > span.boss-main) {
    display: flex;
  }
  .usage :global(.group-head) {
    font:
      600 0.93rem Plex,
      sans-serif;
    color: var(--foreground-quiet);
  }
  .usage :global(.meta-sub) {
    font-size: var(--text-xs);
    color: var(--foreground-quiet);
  }
  .usage :global(.bosses-lede) {
    display: none;
  }
  @media (max-width: 950px) {
    .history {
      --face: 2.286rem;
    }
  }
  @media (max-width: 790px) {
    .columns {
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
    }
    .history {
      overflow-x: auto;
    }
    td {
      min-width: 2.5rem;
    }
  }
</style>
