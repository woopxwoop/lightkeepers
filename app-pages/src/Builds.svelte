<script lang="ts">
  import type { Snippet } from "svelte";
  import { getUiAssetUrl } from "#lib/utils.js";
  import { wears, type Builds, type Progress } from "./characters.ts";
  import { fallback } from "./image.ts";
  import { iconOf } from "./live.ts";
  import Tip from "./Tip.svelte";

  let {
    builds,
    progress,
  }: { builds: NonNullable<Builds["builds"]>; progress: Progress | null } = $props();

  type Weapon = NonNullable<Builds["builds"]>["weapons"][number];
  type ArtifactSet = NonNullable<Builds["builds"]>["sets"][number];

  let talents = $derived(builds.talents);
  let cards = $derived(builds.invest.filter((card) => !talents || card.title !== "Talents"));
  let low = $derived(talents?.lowPriority);

  /** The row whose tooltip shows. */
  let shown = $state.raw<{ row: HTMLElement; name: string; tip: string[] }>();
  const hide = () => (shown = undefined);
  const show = (event: Event, name: string, tip: string[]) => {
    const row = event.currentTarget as HTMLElement;
    // A click focuses the row too, and would leave the tooltip behind.
    if (event.type !== "focus" || row.matches(":focus-visible")) shown = { row, name, tip };
  };

  const label = (name: string, pieces: string, yours: boolean) =>
    [name, pieces, yours && "yours"].filter(Boolean).join(", ");
</script>

{#snippet tile(name: string, icons: (string | null)[], pieces: string, yours: boolean, usable?: boolean)}
  <span
    class={["tile", { yours, usable }]}
    role="img"
    title={label(name, pieces, yours)}
    aria-label={label(name, pieces, yours)}
  >
    <img class={{ half: icons.length > 1 }} src={iconOf(icons[0] ?? null)} alt="" draggable="false" onerror={fallback} />
    {#if icons.length > 1}
      <img class="half other" src={iconOf(icons[1] ?? null)} alt="" draggable="false" onerror={fallback} />
    {/if}
    {#if pieces}<span class="pieces">{pieces}</span>{/if}
    {#if yours}
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
    {/if}
  </span>
{/snippet}

{#snippet weaponTile({ name, icon, fallback: usable }: Weapon)}
  {@render tile(name, [icon], "", progress?.weapon?.name === name, usable)}
{/snippet}

{#snippet setTile({ name, icons, wants, teams, fallback: usable }: ArtifactSet)}
  {@render tile(
    teams ? `${name} (${teams})` : name,
    icons,
    wants.length > 1 ? "2 + 2" : `${wants[0]?.count ?? 4}pc`,
    wears(progress?.sets ?? [], wants),
    usable,
  )}
{/snippet}

{#snippet tiles<T extends { fallback?: boolean }>(all: T[], one: Snippet<[T]>)}
  {@const usable = all.filter((item) => item.fallback)}
  <div class="tiles">
    {#each all.filter((item) => !item.fallback) as item, i (i)}{@render one(item)}{/each}
  </div>
  {#if usable.length}
    <h4 class="also">Also usable</h4>
    <div class="tiles">
      {#each usable as item, i (i)}{@render one(item)}{/each}
    </div>
  {/if}
{/snippet}

<div class="pair">
  <section>
    <h3>Weapons</h3>
    {#if builds.weapons.length}
      {@render tiles(builds.weapons, weaponTile)}
    {:else}
      <p>None yet.</p>
    {/if}
  </section>
  <section>
    <h3>Artifact sets</h3>
    {#if builds.sets.length}
      {@render tiles(builds.sets, setTile)}
    {:else}
      <p>None yet.</p>
    {/if}
  </section>
</div>

<section>
  <h3>Main stats</h3>
  <div class="mains">
    {#each builds.mainStats as { slot, icon, stats } (slot)}
      <div class="box">
        <h4><img src={iconOf(icon)} alt="" draggable="false" onerror={fallback} />{slot}</h4>
        <span class="stats">{stats.join(" / ") || "Any"}</span>
      </div>
    {/each}
  </div>
</section>

{#if builds.substats.length}
  <section>
    <h3>Substats</h3>
    <div class="subs">
      {#each builds.substats as { name, icon } (name)}
        <span class="sub">
          {#if icon}<img src={icon} alt="" draggable="false" onerror={fallback} />{/if}{name}
        </span>
      {/each}
    </div>
  </section>
{/if}

{#if cards.length || talents?.targets.length || low}
  <section>
    <h3>What to invest in</h3>
    <div class="invest">
      {#if low || talents?.targets.length}
        <div class="box">
          <h4>Talents</h4>
          {#if low}
            <strong class="low">Low priority</strong>
            {#if low.ranked}<span>For damage:</span>{/if}
            <div role="list">
              {#each low.rows as row (row.name)}
                <div class="talent" role="listitem">
                  {#if low.ranked}
                    <span class="rank"><span class="sr-only">{row.tied ? "Tied for rank" : "Rank"} </span>{row.rank}</span>
                  {/if}
                  {#if row.icon}<img class:dim={!low.ranked} src={row.icon} alt="" draggable="false" onerror={fallback} />{/if}
                  {row.name}
                  {#if row.conditional}<span class="condition">if you use it</span>{/if}
                </div>
              {/each}
            </div>
          {:else if talents}
            <ol>
              {#each talents.targets as { name, level, crown, tip, icon } (name)}
                <li class="talent">
                  {#if icon}<img class:dim={level === 1} src={icon} alt="" draggable="false" onerror={fallback} />{/if}
                  {name}
                  <b>
                    {#if crown}<img src={getUiAssetUrl("UI_ItemIcon_104319")} alt="Crown" draggable="false" />{/if}
                    {#if tip.length}
                      <button
                        aria-label="{name} Lv {level}"
                        aria-describedby={shown?.tip === tip ? "gain-tip" : undefined}
                        onmouseenter={(event) => show(event, name, tip)}
                        onmouseleave={hide}
                        onfocus={(event) => show(event, name, tip)}
                        onblur={hide}
                      >Lv {level}</button>
                    {:else}
                      Lv {level}
                    {/if}
                  </b>
                </li>
              {/each}
            </ol>
          {/if}
        </div>
      {/if}
      {#each cards as { title, subtitle, fromGuide, rows } (title)}
        <div class="box">
          <h4>
            {title}
            {#if subtitle}<span>{subtitle}</span>{/if}
            {#if fromGuide}<span class="guide">From guides</span>{/if}
          </h4>
          {#each rows as { name, rank, icon, gain, tier, bar, tone, crown, tip }, i (i)}
            <!-- Focusable, so the tooltip is there without a mouse. -->
            <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
            <div
              class="gainrow"
              data-tone={tone}
              role="group"
              aria-label={name}
              aria-describedby={shown?.tip === tip ? "gain-tip" : undefined}
              tabindex="0"
              onmouseenter={(event) => show(event, name, tip)}
              onmouseleave={hide}
              onfocus={(event) => show(event, name, tip)}
              onblur={hide}
            >
              {#if icon}<img src={icon} alt="" draggable="false" loading="lazy" onerror={fallback} />{/if}
              <span class="main">
                <span class="label">
                  {#if rank}<span class="rank">{rank}</span>{/if}
                  {name}
                  {#if crown}<span class="crown">Crown {crown}</span>{/if}
                </span>
                {#if gain}<span class="bar"><span style:width="{bar}%"></span></span>{/if}
              </span>
              <span class="value">
                {#if gain}<b>{gain}</b>{/if}
                {#if tier}<span>{tier}</span>{/if}
              </span>
            </div>
          {/each}
        </div>
      {/each}
    </div>
  </section>
{/if}

<!-- It would stay behind when the panel scrolls. -->
<svelte:document onscrollcapture={hide} />
{#if shown}
  {#key shown}<Tip id="gain-tip" row={shown.row} title={shown.name} lines={shown.tip} />{/key}
{/if}

<style>
  section {
    min-width: 0;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1.4286rem;
  }
  h3,
  h4 {
    margin: 0;
    font: 600 1.0714rem/1.4 Plex, sans-serif;
  }
  h3 {
    margin-bottom: 0.5714rem;
  }
  h4 {
    display: flex;
    align-items: center;
    gap: 0.4286rem;
    font-size: 0.9286rem;
    color: var(--foreground-quiet);
  }
  h4 img {
    width: 1.0714rem;
    height: 1.0714rem;
    object-fit: contain;
  }
  p {
    color: var(--foreground-quiet);
  }
  .tiles {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 0.5rem;
  }
  .tile {
    position: relative;
    aspect-ratio: 1;
    border-radius: 0.6429rem;
    background: var(--control-fill);
    overflow: hidden;
  }
  .also {
    margin: 0.7143rem 0 0.5rem;
  }
  .usable img {
    opacity: 0.55;
  }
  .tile img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: contain;
  }
  .tile .half {
    position: absolute;
    top: 0;
    left: 0;
    width: 66%;
    height: 66%;
  }
  .tile .other {
    top: 22%;
    left: 34%;
  }
  .pieces {
    position: absolute;
    inset: auto 0 0;
    padding: 0.5714rem 0.2857rem 0.0714rem 0;
    background: linear-gradient(transparent, rgb(0 0 0 / 0.75));
    font-size: 0.7857rem;
    font-weight: 700;
    text-align: right;
  }
  .yours {
    box-shadow: inset 0 0 0 0.1429rem var(--gain-strong);
  }
  .yours svg {
    position: absolute;
    top: 0.2143rem;
    left: 0.2143rem;
    width: 1.0714rem;
    padding: 0.1429rem;
    border-radius: 50%;
    background: var(--gain-strong);
    color: var(--background-color);
    stroke-width: 4;
  }
  .mains {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5714rem;
  }
  .box {
    padding: 0.7143rem 0.8571rem;
    border-radius: 0.7857rem;
    background: var(--control-fill);
  }
  h4 span {
    font: 500 0.8571rem Manrope, sans-serif;
  }
  .guide {
    margin-left: auto;
  }
  .stats {
    display: block;
    margin-top: 0.1429rem;
    font-weight: 600;
    line-height: 1.35;
  }
  .subs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .sub {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    height: 2.2857rem;
    padding: 0 0.7857rem 0 0.5714rem;
    border-radius: 0.6429rem;
    background: var(--control-fill);
    font-size: 0.9286rem;
    font-weight: 600;
  }
  .sub img {
    width: 1.2143rem;
    height: 1.2143rem;
    object-fit: contain;
    /* The game's stat icons are black. */
    filter: brightness(0) invert(1);
  }
  .invest {
    display: grid;
    gap: 0.5714rem;
  }
  ol { margin: 0; gap: 0; }
  .talent {
    display: flex;
    align-items: center;
    gap: 0.86rem;
    margin-top: 0.5rem;
    font-weight: 600;
    color: var(--foreground-color);
  }
  .talent img { width: 2.75rem; }
  .dim { opacity: 0.4; }
  .low { display: block; margin: 0.5rem 0 0.25rem; font-size: 1.14rem; }
  .condition { margin-left: auto; color: var(--foreground-quiet); font-weight: 400; }
  .talent b { margin-left: auto; display: flex; align-items: center; gap: 0.35rem; font-size: 1.14rem; }
  .talent b img { width: 1.3rem; }
  .talent button {
    background: none;
    padding: 0;
    font: inherit;
    text-decoration: underline dotted 1px;
    text-underline-offset: 4px;
  }
  .gainrow {
    --gain: var(--foreground-quiet);
    --fill: rgb(255 255 255 / 0.3);
    display: grid;
    grid-template-columns: 2.1429rem minmax(0, 1fr) 5rem;
    align-items: center;
    gap: 0.8571rem;
    margin-top: 0.6429rem;
  }
  .gainrow:focus-visible {
    outline: 0.1429rem solid var(--display-color);
    outline-offset: 0.2143rem;
    border-radius: 0.2857rem;
  }
  .gainrow[data-tone="strong"] {
    --gain: var(--gain-strong);
    --fill: rgb(var(--tint, 255 255 255));
  }
  .gainrow[data-tone="mild"] {
    --gain: var(--gain-mild);
    --fill: rgb(var(--tint, 255 255 255) / 0.6);
  }
  .gainrow img {
    width: 2.1429rem;
    height: 2.1429rem;
    object-fit: contain;
  }
  .main {
    grid-column: 2;
    min-width: 0;
    display: grid;
    gap: 0.3571rem;
  }
  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }
  .rank,
  .crown {
    color: var(--foreground-quiet);
  }
  .rank {
    margin-right: 0.2143rem;
  }
  .crown {
    margin-left: 0.5714rem;
    font-size: 0.9286rem;
    font-weight: 500;
  }
  .bar {
    height: 0.2857rem;
    border-radius: 0.1429rem;
    overflow: hidden;
    background: var(--control-fill);
  }
  .bar span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--fill);
  }
  .value {
    display: grid;
    justify-items: end;
    font-size: 0.9286rem;
    line-height: 1.35;
    color: var(--foreground-quiet);
  }
  .value b {
    font-size: 1rem;
    color: var(--gain);
  }
</style>
