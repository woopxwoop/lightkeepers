<script lang="ts">
  import Badge from "#lib/ui/components/Badge.svelte";
  import Button from "#lib/ui/components/Button.svelte";
  import type { BossClearsView } from "#lib/characters/character-analytics-view.js";
  import { getEnemyAsset } from "#lib/utils.js";

  /**
   * Where players put her: the current rotation's bosses up top (one per
   * field, so a few tiles), then every boss she has cleared across versions.
   * Both views at once — no range switch — since they answer different
   * questions and differ wildly in length.
   */
  let {
    bosses,
    characterName,
  }: { bosses: BossClearsView; characterName: string } = $props();

  const BOSS_ROWS = 6;
  let bossesExpanded = $state(false);
  let nowIds = $derived(new Set(bosses.latest.map((b) => b.enemyId)));
  let history = $derived(bosses.allTime);
  let historyList = $derived(
    bossesExpanded ? history : history.slice(0, BOSS_ROWS),
  );

  const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
  const pct = (share: number) =>
    share > 0 && share < 1 ? "<1%" : `${Math.round(share)}%`;
  const clearsText = (n: number) => `${fmt(n)} ${n === 1 ? "clear" : "clears"}`;
</script>

<section class="analytics-block" aria-labelledby="analytics-bosses-title">
  <h2 class="section-title" id="analytics-bosses-title">
    Where {characterName} is used
  </h2>
  <p class="section-lede bosses-lede">Share of clears, not strength.</p>

  {#if bosses.latest.length > 0}
    <h3 class="eyebrow group-head">
      Now{bosses.latestLabel ? ` · ${bosses.latestLabel}` : ""}
    </h3>
    <ol class="now">
      {#each bosses.latest as boss (boss.enemyId)}
        <li class="now-tile">
          {#if boss.asset}
            <img
              class="now-img"
              src={getEnemyAsset(boss.asset)}
              alt=""
              loading="lazy"
              decoding="async"
            />
          {:else}
            <span class="now-img"></span>
          {/if}
          <span class="now-body">
            <span class="now-share">{pct(boss.share)}</span>
            <span class="now-name" title={boss.name}>{boss.name}</span>
            <span class="meta-sub">{clearsText(boss.clears)}</span>
          </span>
        </li>
      {/each}
    </ol>
  {/if}

  <h3 class="eyebrow group-head">All versions</h3>
  <ol class="bosses">
    {#each historyList as boss (boss.enemyId)}
      <li class="boss">
        {#if boss.asset}
          <img
            class="boss-img"
            src={getEnemyAsset(boss.asset)}
            alt=""
            loading="lazy"
            decoding="async"
          />
        {:else}
          <span class="boss-img"></span>
        {/if}
        <span class="boss-main">
          <span class="boss-name-row">
            <span class="boss-name" title={boss.name}>{boss.name}</span>
            {#if nowIds.has(boss.enemyId)}<Badge tone="gold">Now</Badge>{/if}
          </span>
          <progress
            class="boss-bar"
            aria-hidden="true"
            max="100"
            value={boss.share}
          ></progress>
          <span class="meta-sub"
            >{clearsText(boss.clears)} · {boss.versions}
            {boss.versions === 1 ? "version" : "versions"}</span
          >
        </span>
        <span class="boss-clears">{pct(boss.share)}</span>
      </li>
    {/each}
  </ol>
  {#if history.length > BOSS_ROWS}
    <Button
      variant="secondary"
      class="bosses-more"
      onclick={() => (bossesExpanded = !bossesExpanded)}
      >{bossesExpanded ? "Show fewer" : `Show all ${history.length}`}</Button
    >
  {/if}
</section>

<style>
  .analytics-block {
    margin-top: var(--space-6);
  }

  .analytics-block > .section-title {
    margin: 0 0 var(--space-1);
  }

  .group-head {
    margin: var(--space-4) 0 var(--space-2);
  }

  /* Current rotation: one tile per boss, side by side like the fields. */
  .now {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .now-tile {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
    border-radius: var(--radius-md, 10px);
    background: var(--control-fill);
  }

  .now-img {
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: cover;
    object-position: 50% 15%;
    background: color-mix(in srgb, var(--foreground-color) 6%, transparent);
  }

  .now-body {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    padding: 0.5rem 0.6rem 0.6rem;
    min-width: 0;
  }

  .now-share {
    color: var(--foreground-color);
    font-family: var(--font-display);
    font-size: var(--text-lg, 1.125rem);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }

  .now-name {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    color: var(--foreground-color);
    font-size: var(--text-xs);
    font-weight: 600;
    line-height: 1.25;
  }

  .bosses-lede {
    margin: 0;
  }

  .bosses {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .analytics-block :global(.bosses-more) {
    margin-top: var(--space-3);
  }

  .boss {
    display: grid;
    grid-template-columns: 5.5rem minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-3);
    padding: 0.5rem 0.75rem 0.5rem 0.5rem;
    border-radius: var(--radius-md, 10px);
    background: var(--control-fill);
  }

  /* Stygian art is a wide banner with the boss up top, like the field heroes. */
  .boss-img {
    width: 5.5rem;
    height: 3rem;
    border-radius: 0.6rem;
    object-fit: cover;
    object-position: 50% 15%;
    background: color-mix(in srgb, var(--foreground-color) 6%, transparent);
  }

  .boss-main {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    min-width: 0;
  }

  .boss-name-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }

  .boss-name {
    min-width: 0;
    overflow: hidden;
    color: var(--foreground-color);
    font-size: var(--text-sm);
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .boss-bar {
    appearance: none;
    border: none;
    width: 100%;
    display: block;
    height: 0.4rem;
    border-radius: 999px;
    background: color-mix(in srgb, var(--foreground-color) 8%, transparent);
    overflow: hidden;
  }

  .boss-bar::-webkit-progress-bar {
    background: transparent;
  }
  .boss-bar::-webkit-progress-value {
    background: var(--data-1);
  }
  .boss-bar::-moz-progress-bar {
    background: var(--data-1);
  }

  .boss-clears {
    font-variant-numeric: tabular-nums;
    color: var(--foreground-color);
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 600;
  }
</style>
