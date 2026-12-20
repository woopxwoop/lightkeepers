<script lang="ts">
  import { characterHref } from "#lib/characters/character-href.js";
  import { browser, dev } from "$app/env";
  import { page } from "$app/state";
  import { untrack } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import { get } from "svelte/store";
  import { loadAuditGrades } from "#lib/app/audit-grades.js";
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
    charactersHydrated,
    charactersOwned,
    hasSavedRoster,
  } from "#lib/stores/roster.js";
  import { authClient } from "#lib/auth-client.js";
  import { needsRosterSetup } from "#lib/roster/roster-setup.js";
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
    type AuditFilter,
  } from "#lib/roster/audit-view.js";
  import { addressUrl, readEnum } from "#lib/query-state.js";
  import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";
  import { importPath, rosterPath } from "#lib/ui/nav-links.js";
  import { closePick, openPick, replaceQuery } from "#lib/ui/url-pick.js";
  import AuditQueueRow from "#lib/ui/components/AuditQueueRow.svelte";
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";
  import AuditDetail from "./audit-detail/AuditDetail.svelte";
  import AuditFilterTiles from "./audit-detail/AuditFilterTiles.svelte";
  import Button from "#lib/ui/components/Button.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import InfoPopover from "#lib/ui/components/InfoPopover.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import PageShell from "#lib/ui/components/PageShell.svelte";
  import SectionTabs from "#lib/ui/components/SectionTabs.svelte";

  /**
   * The one switch for everything about artifacts here: loading, grading,
   * ranking, filter, tags, detail and copy. Dev only while the owner tunes the
   * rating; set it to `true` to ship.
   */
  const artifactChecks: boolean = dev;

  let grades = $state<AuditRow[] | null>(null);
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

  const session = authClient.useSession();
  /**
   * Same gate as Abyss and the home-page card. A new guest's default roster
   * owns nearly everyone, so `owned` alone is never empty for them.
   */
  let showRosterSetup = $derived(
    needsRosterSetup({
      sessionPending: $session.isPending,
      hasSavedRoster: $hasSavedRoster,
      sessionData: $session.data,
    }),
  );

  let owned = $derived($charactersOwned.filter((c) => c.isOwned));
  /** Regrade when ids or the progress those grades read changes, not on array identity. */
  let ownedFingerprint = $derived(auditRosterFingerprint(owned));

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
  let checked = $derived(grades ? grades.length - skipped : owned.length);
  let hasArtifacts = $derived(grades?.some((row) => row.artifacts) ?? false);
  let emptyQueueMessage = $derived(
    grades ? auditEmptyQueueMessage(grades) : "",
  );
  let ungradedNote = $derived(grades ? auditUngradedNote(grades) : null);

  type PageView = "loading" | "no_roster" | "error" | "no_data" | "ready";

  /** Wait for usage too so the ranking doesn't reshuffle; a usage failure just loses the ordering. */
  let view = $derived.by((): PageView => {
    if (!$charactersHydrated) return "loading";
    if (showRosterSetup || owned.length === 0) return "no_roster";
    if (loadError) return "error";
    if (loading || !grades) return "loading";
    if (!$tierListLoaded && !$tierListError) return "loading";
    // Someone with levels who couldn't be graded needs that explained instead.
    if (
      skipped > 0 &&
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

  /** Shallow navigations keep the address in `page.shallow`, not `page.url`. */
  let address = $derived(addressUrl(page));
  let filter = $derived(
    readEnum(address, "show", auditFilters(hasArtifacts), "next"),
  );
  let requested = $derived(address.searchParams.get("c"));
  let counts = $derived(auditFilterCounts(buildNext, onTrack));
  let listRows = $derived(auditFilterRows(filter, buildNext, onTrack));
  /** Wide: the panel always shows someone, the first row by default. */
  let selectedRow = $derived(auditSelectedRow(listRows, requested));
  /** Narrow: the sheet opens only for an explicit pick. */
  let sheetRow = $derived(
    requested
      ? (listRows.find((row) => row.nameId === requested) ?? null)
      : null,
  );
  /** Place in Build next, whichever filter is showing. */
  let rankByNameId = $derived(
    new Map(buildNext.map((row, i) => [row.nameId, i + 1])),
  );

  const EMPTY_FILTER_MESSAGE: Record<Exclude<AuditFilter, "next">, string> = {
    levels: "Everyone meets their Builds targets.",
    artifacts: "No artifacts flagged.",
    done: "No one is fully on track yet.",
  };
  let emptyListMessage = $derived(
    filter === "next" ? emptyQueueMessage : EMPTY_FILTER_MESSAGE[filter],
  );

  function rankOf(row: AuditRow): number | null {
    return rankByNameId.get(row.nameId) ?? null;
  }

  function usageOf(row: AuditRow): string | null {
    return auditUsageLabel(usageByNameId.get(row.nameId));
  }

  /** On a phone the pick is pushed, so Back closes the sheet. */
  function select(nameId: string) {
    if (narrow.current) openPick({ c: nameId });
    else replaceQuery({ c: nameId });
  }

  function pickFilter(next: AuditFilter) {
    replaceQuery({ show: next === "next" ? null : next, c: null });
  }

  /** ↑/↓ inside the list move the selection and focus with it. */
  function onListKeydown(event: KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (listRows.length === 0) return;
    event.preventDefault();
    const at = listRows.findIndex((row) => row.nameId === selectedRow?.nameId);
    const delta = event.key === "ArrowDown" ? 1 : -1;
    const next =
      listRows[Math.min(listRows.length - 1, Math.max(0, at + delta))];
    if (!narrow.current) select(next.nameId);
    document.getElementById(`audit-row-${next.nameId}`)?.focus();
  }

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
    loadAuditGrades(roster, { artifactChecks })
      .then((result) => {
        if (!cancelled) grades = result;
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

<PageShell class="gap-6">
  <header class="page-head">
    <div class="page-head-text">
      <SectionTabs section="planner" />
      <h1 class="page-title">Build Audit</h1>
      <p class="page-meta">
        {#if view !== "no_roster" && view !== "no_data"}
          {checked} characters checked against Builds targets · ranked by Stygian
          usage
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

  {#if view === "loading"}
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

    <AuditFilterTiles
      {filter}
      {counts}
      artifactChecks={hasArtifacts}
      onpick={pickFilter}
    />

    <div class="workspace">
      <section class="queue" aria-labelledby="audit-list-title">
        <div class="queue-head">
          <h2 class="section-title" id="audit-list-title">
            {#if filter === "done"}
              {AUDIT_FILTER_LABEL[filter]}
            {:else}
              <InfoPopover label={AUDIT_FILTER_LABEL[filter]} align="start">
                Ranked by Stygian usage.
              </InfoPopover>
            {/if}
          </h2>
          <span class="queue-count">{listRows.length}</span>
        </div>
        {#if listRows.length === 0}
          <p class="section-lede">{emptyListMessage}</p>
        {:else}
          <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
          <ol class="queue-list" onkeydown={onListKeydown}>
            {#each listRows as row (row.nameId)}
              <AuditQueueRow
                {row}
                rank={rankOf(row)}
                usage={usageOf(row)}
                selected={narrow.current
                  ? sheetRow?.nameId === row.nameId
                  : selectedRow?.nameId === row.nameId}
                onselect={() => select(row.nameId)}
              />
            {/each}
          </ol>
        {/if}
        <!-- An empty Build next already says it. -->
        {#if ungradedNote && filter !== "done" && (filter !== "next" || listRows.length > 0)}
          <p class="section-lede">{ungradedNote}</p>
        {/if}
        {#if skipped > 0 && filter !== "done"}
          <p class="section-lede">
            {skipped} without levels.
            <a class="text-link" href={importPath}>Import account</a>
          </p>
        {/if}
      </section>

      {#if !narrow.current && selectedRow}
        <div class="pane">
          <AuditDetail
            row={selectedRow}
            rank={rankOf(selectedRow)}
            usage={usageOf(selectedRow)}
            href={characterHref(selectedRow.nameId)}
            plannerState={rankOf(selectedRow) != null
              ? plannerStateFor(selectedRow)
              : "none"}
            busy={plannerBusy}
            onAdd={() => selectedRow && addToPlanner([selectedRow])}
          />
        </div>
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
    open={sheetRow != null}
    onclose={() => closePick({ c: null })}
    size="bottom"
    openInUrl
    label={sheetRow?.character.name ?? sheetRow?.nameId ?? "Character"}
  >
    {#snippet head()}
      <h2 class="sheet-title">
        {sheetRow?.character.name ?? sheetRow?.nameId ?? ""}
      </h2>
    {/snippet}
    {#if sheetRow}
      <AuditDetail
        row={sheetRow}
        rank={rankOf(sheetRow)}
        usage={usageOf(sheetRow)}
        href={characterHref(sheetRow.nameId)}
        plannerState={rankOf(sheetRow) != null
          ? plannerStateFor(sheetRow)
          : "none"}
        busy={plannerBusy}
        onAdd={() => sheetRow && addToPlanner([sheetRow])}
        titled={false}
      />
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

  .workspace {
    display: grid;
    grid-template-columns: minmax(20rem, 26rem) minmax(0, 1fr);
    align-items: start;
    gap: var(--space-5);
  }

  .queue {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }

  .queue-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
    padding: 0 0.25rem;
  }

  .queue-count {
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    color: var(--foreground-mid);
  }

  .queue-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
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
