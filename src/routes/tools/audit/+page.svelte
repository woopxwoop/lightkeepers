<script lang="ts">
  import { characterHref } from "#lib/characters/character-href.js";
  import { browser, dev } from "$app/env";
  import { page } from "$app/state";
  import { tick, untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { get } from "svelte/store";
  import { loadAuditGrades } from "#lib/app/audit-grades.js";
  import { useIgnored } from "#lib/app/ignored.svelte.js";
  import {
    getRosterWeaponsCached,
    rosterInventoryVersion,
  } from "#lib/app/roster-inventory.js";
  import { loadUpgradeCosts } from "#lib/app/upgrade-costs.js";
  import {
    auditEmptyQueueMessage,
    auditRosterFingerprint,
    auditUngradedNote,
    buildNextRows,
    onTrackRows,
    skippedRows,
    type AuditRow,
  } from "#lib/roster/audit-grades.js";
  import {
    appendAuditSuggestions,
    auditRowPlannerState,
    type AuditPlannerState,
  } from "#lib/planner/audit-planner-goals.js";
  import { goalsSync } from "#lib/app/goals-sync.js";
  import { useGoalsDraft } from "#lib/app/goals-draft.svelte.js";
  import {
    rosterLoadFailed,
    charactersHydrated,
    charactersOwned,
    showRosterSetup,
  } from "#lib/stores/roster.js";
  import RosterLoadError from "#lib/ui/components/RosterLoadError.svelte";
  import {
    ensureTierList,
    tierList,
    tierListError,
    tierListLoaded,
  } from "#lib/stores/tierlist.js";
  import { stygianUsageByNameId } from "#lib/boards/tierlist.js";
  import {
    AUDIT_FILTER_LABEL,
    auditFilterCounts,
    auditFilterRows,
    auditFilters,
    auditSelectedRow,
    auditUsageLabel,
    splitIgnored,
    type AuditFilter,
    type AuditListItem,
  } from "#lib/roster/audit-view.js";
  import { addressUrl, readEnum } from "#lib/query-state.js";
  import type { CharacterOwned } from "#lib/definitions.js";
  import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";
  import { importPath, rosterPath } from "#lib/ui/nav-links.js";
  import { closePick, openPick, replaceQuery } from "#lib/ui/url-pick.js";
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";
  import AuditDetail from "./audit-detail/AuditDetail.svelte";
  import AuditFilterTiles from "./audit-detail/AuditFilterTiles.svelte";
  import AuditIgnored from "./audit-detail/AuditIgnored.svelte";
  import AuditIgnoredProblem from "./audit-detail/AuditIgnoredProblem.svelte";
  import AuditQueue from "./audit-detail/AuditQueue.svelte";
  import Button from "#lib/ui/components/Button.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";

  /**
   * The one switch for everything about artifacts here: loading, grading,
   * ranking, filter, tags, detail and copy. Dev only while the owner tunes the
   * rating; set it to `true` to ship.
   */
  const artifactChecks: boolean = dev;

  /** The last load: how to grade, and who was owned then. */
  let graded = $state.raw<{
    grade: Awaited<ReturnType<typeof loadAuditGrades>>;
    owned: readonly CharacterOwned[];
  } | null>(null);
  let loading = $state(true);
  let loadError = $state(false);
  let gradeRetry = $state(0);

  let plannerCatalog = $state<UpgradeCostsCatalog | null>(null);
  /** Planner goals: follows storage, merges on Save (`goals-draft`). */
  const goals = useGoalsDraft();
  let plannerGoals = $derived(goals.hydrated ? goals.state : null);
  /** Why the last goals read or send failed. */
  let plannerSyncError = $derived(goals.error ?? "");
  let plannerBusy = $state(false);
  let plannerError = $state<string | null>(null);

  let owned = $derived($charactersOwned.filter((c) => c.isOwned));
  /** Regrade when ids or the progress those grades read changes, not on array identity. */
  let ownedFingerprint = $derived(auditRosterFingerprint(owned));

  const ignored = useIgnored();
  let split = $derived(splitIgnored(graded?.owned ?? owned, ignored.ids));
  let grades = $derived(graded ? graded.grade(split.checked) : null);

  let usageByNameId = $derived(stygianUsageByNameId($tierList));
  let buildNext = $derived(grades ? buildNextRows(grades, usageByNameId) : []);
  /** Passed the audit, most-used first. */
  let onTrack = $derived(
    grades
      ? onTrackRows(grades).sort(
          (a, b) =>
            (usageByNameId.get(b.nameId) ?? 0) -
              (usageByNameId.get(a.nameId) ?? 0) ||
            a.sortName.localeCompare(b.sortName),
        )
      : [],
  );
  /** Only marked as owned: nothing to compare with Builds. */
  let skipped = $derived(grades ? skippedRows(grades).length : 0);
  /** From one grading pass, so a roster change can't mix old and new counts. */
  let checked = $derived(
    grades ? grades.length - skipped : split.checked.length,
  );
  let hasArtifacts = $derived(grades?.some((row) => row.artifacts) ?? false);
  let emptyQueueMessage = $derived(
    grades ? auditEmptyQueueMessage(grades) : "",
  );
  let ungradedNote = $derived(grades ? auditUngradedNote(grades) : null);

  type PageView = "loading" | "no_roster" | "error" | "no_data" | "ready";

  /** Wait for usage too so the ranking doesn't reshuffle; a usage failure just loses the ordering. */
  let view = $derived.by((): PageView => {
    if (!$charactersHydrated) return "loading";
    if ($showRosterSetup || owned.length === 0) return "no_roster";
    if (loadError) return "error";
    if (loading || !grades || !ignored.known) return "loading";
    if (!$tierListLoaded && !$tierListError) return "loading";
    // Someone with levels who couldn't be graded needs that explained instead.
    if (
      skipped > 0 &&
      split.ignored.length === 0 &&
      buildNext.length + onTrack.length === 0 &&
      !grades.some((row) => row.levelsKnown)
    ) {
      return "no_data";
    }
    return "ready";
  });

  function plannerStateFor(row: AuditRow): AuditPlannerState {
    return auditRowPlannerState(plannerGoals, plannerCatalog, row);
  }

  let addableRows = $derived(
    buildNext.filter((row) => plannerStateFor(row) === "add"),
  );
  /** Narrow screens get the list alone; a pick opens the bottom sheet. */
  const narrow = new MediaQuery("max-width: 899px");
  /** The filter row scrolls here, so Ignored also gets a link up top. */
  const phone = new MediaQuery("max-width: 640px");

  /** Shallow navigations keep the address in `page.shallow`, not `page.url`. */
  let address = $derived(addressUrl(page));
  let filters = $derived(auditFilters(hasArtifacts, split.ignored.length > 0));
  let filter = $derived(readEnum(address, "show", filters, "next"));
  let requested = $derived(address.searchParams.get("c"));
  let counts = $derived(
    auditFilterCounts(buildNext, onTrack, split.ignored.length),
  );

  const checkedItem = (row: AuditRow): AuditListItem => ({
    nameId: row.nameId,
    character: row.character,
    row,
  });
  const ignoredItem = (character: CharacterOwned): AuditListItem => ({
    nameId: character.name_id,
    character,
    row: null,
  });
  let listItems = $derived(
    filter === "ignored"
      ? split.ignored.map(ignoredItem)
      : auditFilterRows(filter, buildNext, onTrack).map(checkedItem),
  );

  /**
   * Whoever was just ignored or stopped being ignored: they left the list, and
   * the panel stays on them so it can be undone.
   */
  let heldId = $state<string | null>(null);
  let held = $derived.by((): AuditListItem | null => {
    if (!heldId) return null;
    const row = grades?.find((r) => r.nameId === heldId);
    if (row) return checkedItem(row);
    const character = split.ignored.find((c) => c.name_id === heldId);
    return character ? ignoredItem(character) : null;
  });
  /** Wide: the panel always shows someone, the first row by default. */
  let selected = $derived(held ?? auditSelectedRow(listItems, requested));
  /** Narrow: the sheet opens only for an explicit pick. */
  let sheetItem = $derived.by((): AuditListItem | null => {
    if (!requested) return null;
    if (held?.nameId === requested) return held;
    return listItems.find((item) => item.nameId === requested) ?? null;
  });
  let sheetOpen = $derived(narrow.current && sheetItem != null);
  /** Place in Build next, whichever filter is showing. */
  let rankByNameId = $derived(
    new Map(buildNext.map((row, i) => [row.nameId, i + 1])),
  );

  const EMPTY_FILTER_MESSAGE: Record<
    Exclude<AuditFilter, "next" | "ignored">,
    string
  > = {
    levels: "Everyone meets their Builds targets.",
    artifacts: "No artifacts flagged.",
    done: "No one is fully on track yet.",
  };
  let emptyListMessage = $derived(
    filter === "next" || filter === "ignored" || checked === 0
      ? emptyQueueMessage
      : EMPTY_FILTER_MESSAGE[filter],
  );

  function rankOf(row: AuditRow): number | null {
    return rankByNameId.get(row.nameId) ?? null;
  }

  function usageOf(row: AuditRow): string | null {
    return auditUsageLabel(usageByNameId.get(row.nameId));
  }

  /** On a phone the pick is pushed, so Back closes the sheet. */
  function select(nameId: string) {
    heldId = null;
    if (narrow.current) openPick({ c: nameId });
    else replaceQuery({ c: nameId });
  }

  function pickFilter(next: AuditFilter) {
    heldId = null;
    replaceQuery({ show: next === "next" ? null : next, c: null });
  }

  /** The button pressed is replaced by its opposite, so focus moves there. */
  async function setIgnored(nameId: string, on: boolean) {
    heldId = nameId;
    ignored.set(nameId, on);
    await tick();
    document.querySelector<HTMLElement>("[data-ignore-toggle]")?.focus();
  }

  // No one is ignored any more. Left in the address, the filter would come
  // back by itself the next time someone is.
  $effect(() => {
    if (view !== "ready" || split.ignored.length > 0) return;
    if (address.searchParams.get("show") === "ignored") {
      untrack(() => replaceQuery({ show: null }));
    }
  });

  function retryGrades() {
    gradeRetry += 1;
  }

  /** Catalog for Add / In Planner. Goals come from `goals`. */
  async function readyCatalog(): Promise<UpgradeCostsCatalog | null> {
    if (plannerCatalog) return plannerCatalog;
    try {
      plannerCatalog = await loadUpgradeCosts();
      return plannerCatalog;
    } catch {
      return null;
    }
  }

  async function addToPlanner(rows: AuditRow[]) {
    if (plannerBusy || rows.length === 0) return;
    plannerBusy = true;
    plannerError = null;
    const goalsAccount = get(goalsSync().view).account;
    try {
      const catalog = await readyCatalog();
      if (get(goalsSync().view).account !== goalsAccount) return;
      if (!catalog || !goals.hydrated) {
        plannerError = "Couldn’t load the Planner right now";
        return;
      }
      const result = appendAuditSuggestions(goals.state, catalog, rows, {
        owned: untrack(() => $charactersOwned),
        weapons: getRosterWeaponsCached(),
      });
      if (result.added === 0) return;
      let saved: Awaited<ReturnType<typeof goals.apply>> = null;
      try {
        saved = await goals.apply(result.state);
      } catch {
        plannerError = "Couldn't add those to the Planner — try again";
        return;
      }
      if (!saved || saved.kept) return;
      plannerError = "Couldn't add those to the Planner — try again";
    } finally {
      plannerBusy = false;
    }
  }

  $effect(() => {
    if (browser) ensureTierList().catch(() => {});
  });

  /** Warm the catalog so rows show Add / In Planner before any click. */
  $effect(() => {
    if (browser) untrack(() => void readyCatalog());
  });

  $effect(() => {
    if (!browser || !$charactersHydrated) return;
    void ownedFingerprint;
    void gradeRetry;
    void $rosterInventoryVersion;
    const roster = untrack(() => owned);
    let cancelled = false;
    loading = true;
    loadError = false;
    loadAuditGrades({ artifactChecks })
      .then((grade) => {
        if (!cancelled) graded = { grade, owned: roster };
      })
      .catch(() => {
        if (!cancelled) loadError = true;
      })
      .finally(() => {
        if (!cancelled) loading = false;
      });
    return () => {
      cancelled = true;
    };
  });
</script>

{#snippet detail({ nameId, character, row }: AuditListItem, titled: boolean)}
  {#if row}
    <AuditDetail
      {row}
      rank={rankOf(row)}
      usage={usageOf(row)}
      href={characterHref(nameId)}
      plannerState={rankOf(row) != null ? plannerStateFor(row) : "none"}
      busy={plannerBusy}
      onAdd={() => addToPlanner([row])}
      onIgnore={() => setIgnored(nameId, true)}
      {titled}
    />
  {:else}
    <AuditIgnored
      {nameId}
      {character}
      {titled}
      onstop={() => setIgnored(nameId, false)}
    />
  {/if}
{/snippet}

<PageShell class="gap-6">
  <header class="page-head">
    <div class="page-head-text">
      <SectionTabs section="planner" />
      <h1 class="page-title">Build Audit</h1>
      <p class="page-meta">
        {#if view !== "no_roster" && view !== "no_data"}
          {checked}
          {checked === 1 ? "character" : "characters"} checked
          {#if phone.current && view === "ready" && split.ignored.length > 0}
            ·
            <button
              type="button"
              class="text-link ignored-link"
              onclick={() => pickFilter("ignored")}
              >{split.ignored.length} ignored</button
            ><br />Ranked by Stygian usage
          {:else}
            against Builds targets · ranked by Stygian usage
          {/if}
        {:else}
          {artifactChecks
            ? "See which characters need levels, talents or artifacts next"
            : "See which characters need levels or talents next"}
        {/if}
      </p>
    </div>
    {#if view === "ready" && buildNext.length > 0}
      <div class="head-actions">
        {#if plannerError}
          <p class="planner-error" role="alert">{plannerError}</p>
        {/if}
        <Button
          variant="primary"
          disabled={plannerBusy || addableRows.length === 0}
          onclick={() => addToPlanner(addableRows)}
        >
          {addableRows.length > 0
            ? `Add ${addableRows.length} to Planner`
            : "All in Planner"}
        </Button>
      </div>
    {/if}
  </header>

  {#if $rosterLoadFailed}
    <RosterLoadError />
  {:else if view === "loading"}
    <LoadingState
      variant="pulse"
      message="Checking your characters against Builds targets…"
    />
  {:else if view === "no_roster"}
    <EmptyState message="Set up your roster to audit your builds.">
      {#snippet action()}
        <a class="audit-cta" href={rosterPath}>Configure roster</a>
      {/snippet}
    </EmptyState>
  {:else if view === "no_data"}
    <EmptyState message="Add your levels to audit your builds.">
      {#snippet action()}
        <a class="audit-cta" href={importPath}>Import account</a>
      {/snippet}
    </EmptyState>
  {:else if view === "error"}
    <EmptyState message="Couldn’t load your builds right now.">
      {#snippet action()}
        <Button variant="secondary" onclick={retryGrades}>Try again</Button>
      {/snippet}
    </EmptyState>
  {:else}
    {#if plannerSyncError}
      <p class="planner-error" role="status">{plannerSyncError}</p>
    {/if}
    {#if !sheetOpen}<AuditIgnoredProblem {ignored} />{/if}

    <AuditFilterTiles
      {filter}
      {counts}
      {filters}
      artifactChecks={hasArtifacts}
      onpick={pickFilter}
    />

    <div class="workspace">
      <AuditQueue
        {filter}
        items={listItems}
        selectedId={(narrow.current ? sheetItem : selected)?.nameId ?? null}
        emptyMessage={emptyListMessage}
        {ungradedNote}
        {skipped}
        {rankOf}
        {usageOf}
        arrowsSelect={!narrow.current}
        onselect={select}
      />

      {#if !narrow.current && selected}
        <div class="pane">{@render detail(selected, true)}</div>
      {/if}
    </div>

    <p class="audit-note">
      Targets come from top teams in Builds. Weapon levels only count when they
      change damage.
    </p>
  {/if}
</PageShell>

{#if narrow.current && view === "ready"}
  <ModalSheet
    open={sheetOpen}
    onclose={() => closePick({ c: null })}
    size="bottom"
    openInUrl
    label={sheetItem?.character.name ?? sheetItem?.nameId ?? "Character"}
  >
    {#snippet head()}
      <h2 class="sheet-title">
        {sheetItem?.character.name ?? sheetItem?.nameId ?? ""}
      </h2>
    {/snippet}
    {#if sheetItem}
      <AuditIgnoredProblem {ignored} />
      {@render detail(sheetItem, false)}
    {/if}
  </ModalSheet>
{/if}

<style>
  .page-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--space-3);
    padding-bottom: var(--space-3);
    border-bottom: var(--border-width) solid rgba(255, 255, 255, 0.14);
  }

  .head-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-2) var(--space-3);
  }

  .audit-cta {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.35rem 0.7rem;
    border-radius: var(--radius-md);
    border: var(--border-width) solid var(--accent-1);
    background: var(--accent-1);
    color: var(--control-knob-on);
    font-size: var(--text-sm);
    font-weight: 600;
    text-decoration: none;
  }

  .audit-cta:hover {
    background: color-mix(in srgb, var(--accent-1) 88%, white);
    border-color: color-mix(in srgb, var(--accent-1) 88%, white);
  }

  .planner-error {
    font-size: var(--text-xs);
    color: var(--foreground-mid);
  }

  .ignored-link {
    cursor: pointer;
  }

  .workspace {
    display: grid;
    grid-template-columns: minmax(20rem, 26rem) minmax(0, 1fr);
    align-items: start;
    gap: var(--space-5);
  }

  /* The list scrolls past it; the panel stays in view beside it, below the
     fixed nav, and scrolls on its own when taller than what's left. */
  .pane {
    position: sticky;
    top: calc(var(--nav-height) + var(--space-4));
    max-height: calc(100dvh - var(--nav-height) - 2 * var(--space-4));
    overscroll-behavior: contain;
    overflow-y: auto;
    min-width: 0;
    padding: var(--space-5);
    border: var(--border-width) solid rgba(255, 255, 255, 0.08);
    border-radius: var(--radius-lg);
    background: var(--background-mid);
  }

  .sheet-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-lg);
    font-weight: 600;
  }

  .audit-note {
    margin-top: var(--space-2);
    padding-top: var(--space-4);
    border-top: var(--border-width) solid rgba(255, 255, 255, 0.12);
    max-width: 60ch;
    font-size: var(--text-xs);
    line-height: 1.55;
    color: var(--foreground-mid);
  }

  @media (max-width: 899px) {
    .workspace {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
