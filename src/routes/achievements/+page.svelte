<script lang="ts">
  /**
   * The player's in-game achievements, read-only: the desktop app uploads
   * them. Categories sit beside the list, or in a menu on narrow screens.
   */
  import { page } from "$app/state";
  import { MediaQuery } from "svelte/reactivity";
  import { loadAchievements } from "#lib/app/achievements.js";
  import { assetUrl } from "#lib/asset-urls.js";
  import { authClient } from "#lib/auth-client.js";
  import type { Achievements } from "#lib/definitions.js";
  import { addressUrl, readEnum } from "#lib/query-state.js";
  import {
    achievementCatalog,
    type AchievementCatalog,
  } from "#lib/roster/achievement-catalog.js";
  import {
    ACHIEVEMENT_SHOWS,
    achievementGroups,
    achievementRows,
    filterAchievementRows,
    primogemsLeft,
    type AchievementShow,
  } from "#lib/roster/achievements-view.js";
  import Button from "#lib/ui/components/Button.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import FromTheApp from "#lib/ui/components/FromTheApp.svelte";
  import GetTheApp from "#lib/ui/components/GetTheApp.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";
  import Select from "#lib/ui/components/Select.svelte";
  import SignInButtons from "#lib/ui/components/SignInButtons.svelte";
  import { achievementsPath } from "#lib/ui/nav-links.js";
  import { replaceQuery } from "#lib/ui/url-pick.js";
  import AchievementCategories from "./achievements-view/AchievementCategories.svelte";
  import AchievementItem from "./achievements-view/AchievementItem.svelte";

  const PAGE_SIZE = 50;
  const SHOW_LABEL: Record<AchievementShow, string> = {
    todo: "To do",
    done: "Done",
  };

  const session = authClient.useSession();
  let userId = $derived($session.data?.user?.id ?? null);

  type Loaded = { catalog: AchievementCatalog; saved: Achievements | null };
  let loaded = $state.raw<Loaded | null>(null);
  let failed = $state(false);

  $effect(() => {
    const id = userId;
    // Another account's list must not stay up while this one loads.
    loaded = null;
    if (id) void refresh();
    return () => (latest += 1);
  });

  /** Only the newest refresh may show its result. */
  let latest = 0;
  async function refresh() {
    const run = ++latest;
    failed = false;
    try {
      const [catalog, saved] = await Promise.all([
        achievementCatalog(),
        loadAchievements(),
      ]);
      if (run === latest) loaded = { catalog, saved };
    } catch (err) {
      if (run !== latest) return;
      console.error("Achievements load failed:", err);
      failed = true;
    }
  }

  /** The desktop app may have uploaded while the player was in the game. */
  function refreshOnReturn() {
    if (document.visibilityState === "visible" && userId) void refresh();
  }

  /** Shallow navigations keep the address in `page.shallow`, not `page.url`. */
  let address = $derived(addressUrl(page));
  let show = $derived(readEnum(address, "show", ACHIEVEMENT_SHOWS, "todo"));
  let search = $state("");

  let view = $derived.by(() => {
    if (!loaded?.saved) return null;
    const { catalog, saved } = loaded;
    return {
      groups: achievementGroups(catalog, saved),
      primogems: primogemsLeft(catalog, saved),
      rows: {
        todo: achievementRows(catalog, saved, "todo"),
        done: achievementRows(catalog, saved, "done"),
      },
    };
  });
  let picked = $derived.by(() => {
    const id = address.searchParams.get("category");
    return (
      view?.groups.find((group) => String(group.category?.id) === id) ??
      view?.groups[0]
    );
  });
  let category = $derived(picked?.category?.id ?? null);
  let rows = $derived(
    view ? filterAchievementRows(view.rows[show], category, search) : [],
  );

  /** Rows mounted so far; starts over whenever the filters change. */
  let visible = $derived.by(() => {
    void show;
    void category;
    void search;
    return PAGE_SIZE;
  });

  const narrow = new MediaQuery("max-width: 899px");
  let categoryOptions = $derived(
    (view?.groups ?? []).map(({ category, done, total }) => ({
      value: String(category?.id ?? ""),
      label: `${category?.name ?? "All"} (${done}/${total})`,
    })),
  );

  const count = (n: number) => n.toLocaleString("en-US");

  function pickCategory(id: number | string | null) {
    replaceQuery({ category: id === null ? null : String(id) });
  }
</script>

<svelte:document onvisibilitychange={refreshOnReturn} />

{#snippet trophy()}
  <img
    class="trophy"
    src={assetUrl("UI_AchievementIcon_O001")}
    alt=""
    width="112"
    height="112"
  />
{/snippet}

<PageShell class="gap-5">
  <header class="page-head">
    <div class="page-head-text">
      <SectionTabs section="account" />
      <h1 class="sr-only">Achievements</h1>
    </div>
    {#if view}
      {@const { done, total } = view.groups[0]}
      <section class="total" aria-label="Total">
        <p class="total-count">
          {count(done)} <span class="total-of">/ {count(total)}</span>
        </p>
        <p class="total-left">
          <img
            src={assetUrl("UI_ItemIcon_201")}
            alt="Primogems"
            width="24"
            height="24"
          />
          {count(view.primogems)} left
        </p>
        <span class="total-bar" style:--part={done / total}></span>
      </section>
    {/if}
  </header>

  {#if loaded && failed}
    <p class="stale" role="status">
      Could not refresh achievements.
      <Button onclick={refresh}>Try again</Button>
    </p>
  {/if}

  {#if $session.isPending || (userId && !loaded && !failed)}
    <LoadingState message="Loading achievements…" />
  {:else if !userId}
    <EmptyState>
      {@render trophy()}
      <p>Sign in to see your achievements.</p>
      <FromTheApp />
      {#snippet action()}
        <SignInButtons callbackURL={achievementsPath} />
      {/snippet}
    </EmptyState>
  {:else if !loaded}
    <EmptyState message="Could not load achievements.">
      {#snippet action()}
        <Button variant="secondary" onclick={refresh}>Try again</Button>
      {/snippet}
    </EmptyState>
  {:else if !view || !picked}
    <EmptyState>
      {@render trophy()}
      <p>No achievements saved yet.</p>
      <p>Log in to Genshin with the Lightkeepers Desktop App open.</p>
      {#snippet action()}
        <GetTheApp />
      {/snippet}
    </EmptyState>
  {:else}
    <div class="workspace">
      {#if !narrow.current}
        <AchievementCategories
          groups={view.groups}
          selected={category}
          onpick={pickCategory}
        />
      {/if}
      <section aria-label="Achievements">
        <div class="filters">
          <div class="shows" role="group" aria-label="Show">
            {#each ACHIEVEMENT_SHOWS as id (id)}
              <button
                type="button"
                class="show"
                aria-pressed={show === id}
                onclick={() =>
                  replaceQuery({ show: id === "todo" ? null : id })}
              >
                {SHOW_LABEL[id]}
                <span class="show-count">
                  {count(
                    id === "done" ? picked.done : picked.total - picked.done,
                  )}
                </span>
              </button>
            {/each}
          </div>
          {#if narrow.current}
            <Select
              class="category-select"
              aria-label="Category"
              trigger={picked.category?.name ?? "All"}
              options={categoryOptions}
              bind:value={() => String(category ?? ""), pickCategory}
            />
          {/if}
          <input
            type="search"
            class="search"
            placeholder="Search"
            aria-label="Search achievements"
            bind:value={search}
          />
        </div>

        {#if rows.length === 0}
          <EmptyState
            message={search.trim()
              ? "No matches."
              : show === "todo"
                ? "All done."
                : "None finished yet."}
          />
        {:else}
          <ul aria-label={SHOW_LABEL[show]}>
            {#each rows.slice(0, visible) as row (row.id)}
              <AchievementItem {row} showCategory={category === null} />
            {/each}
          </ul>
          {#if visible < rows.length}
            <div class="more">
              <Button onclick={() => (visible += PAGE_SIZE)}>Show more</Button>
            </div>
          {/if}
        {/if}
      </section>
    </div>
  {/if}
</PageShell>

<style>
  .page-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-4) var(--space-8);
  }

  /* The section tabs need the full width on a phone. */
  .page-head-text {
    flex: 1 1 auto;
  }

  .total {
    flex: 0 1 26rem;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem var(--space-4);
    font-variant-numeric: tabular-nums;
  }

  .total-count {
    font-family: var(--font-display);
    font-size: 2rem;
    font-weight: 600;
    line-height: 1;
    color: var(--display-color);
  }

  .total-of {
    color: var(--foreground-color);
    font-size: var(--text-lg);
    font-weight: 500;
  }

  .total-left {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    color: var(--foreground-color);
    font-size: var(--text-md);
  }

  .total-bar {
    flex: 0 0 100%;
    height: 6px;
    border-radius: var(--radius-pill);
    background: linear-gradient(var(--display-color), var(--display-color)) 0
      0 / calc(var(--part) * 100%) 100% no-repeat var(--control-fill-hover);
  }

  .stale {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    color: var(--foreground-color);
    font-size: var(--text-sm);
  }

  .trophy {
    margin: 0 auto var(--space-4);
  }

  .workspace {
    display: grid;
    grid-template-columns: minmax(16rem, 20rem) minmax(0, 1fr);
    align-items: start;
    gap: var(--space-6);
  }

  .filters {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-3);
    padding-bottom: var(--space-4);
  }

  .shows {
    display: inline-flex;
    gap: 0.25rem;
    padding: 0.25rem;
    border-radius: var(--radius-md);
    background: var(--control-fill);
  }

  .show {
    flex: 1;
    min-height: 2.35rem;
    padding: 0 1rem;
    border-radius: calc(var(--radius-md) - 2px);
    color: var(--foreground-color);
    font-family: var(--font-display);
    font-size: var(--text-md);
    font-weight: 600;
    white-space: nowrap;
    transition: var(--control-transition);
  }

  .show:hover {
    color: var(--foreground-color);
    background: var(--control-fill-hover);
  }

  /* ADR-0012: selected = cream fill, dark text. */
  .show[aria-pressed="true"] {
    background: var(--display-color);
    color: var(--display-ink);
  }

  .show-count {
    margin-left: 0.2rem;
    font-variant-numeric: tabular-nums;
    opacity: 0.75;
  }

  .search {
    flex: 0 1 12rem;
    min-width: 0;
    min-height: 2.75rem;
    padding: 0 0.9rem;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-color);
    font-size: var(--text-base);
  }

  .search::placeholder {
    color: color-mix(in srgb, var(--foreground-color) 65%, transparent);
  }

  .more {
    display: flex;
    justify-content: center;
    padding-top: var(--space-5);
  }

  @media (max-width: 899px) {
    .total {
      flex-basis: 100%;
    }

    .workspace {
      grid-template-columns: minmax(0, 1fr);
    }

    .shows {
      flex: 0 0 100%;
    }

    .filters :global(.category-select),
    .search {
      flex: 1 1 0;
    }

    .filters :global(.category-select .select-trigger) {
      flex: 1;
      justify-content: space-between;
      min-width: 0;
      min-height: 2.75rem;
    }
  }
</style>
