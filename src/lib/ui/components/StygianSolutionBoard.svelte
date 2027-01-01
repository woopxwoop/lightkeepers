<script lang="ts">
  /**
   * Stygian build-your-board (ADR-0014). Without a saved roster, every mode
   * runs as if the player owned everyone.
   */
  import {
    liveFieldMessage,
    type LiveStygian,
  } from "#lib/boards/live-stygian.js";
  import { untrack, type Snippet } from "svelte";
  import {
    teamsOwnedStygian,
    teamsOwnedStatus,
    ensureTeamsOwned,
  } from "#lib/stores/teams.js";
  import {
    allTeamsStygian,
    stygianEnemiesBoard,
    stygianClearedBossesBoard,
    staticBoardsPhase,
    staticBoardsView,
    ensureStaticBoards,
    rosterBoardVersions,
  } from "#lib/stores/boards.js";
  import {
    rosterLoadFailed,
    charactersOwned,
    charactersHydrated,
    showRosterSetup,
  } from "#lib/stores/roster.js";
  import RosterLoadError from "#lib/ui/components/RosterLoadError.svelte";
  import {
    displayPreferences,
    setDisplayPreferences,
  } from "#lib/stores/preferences.js";
  import {
    stygianVersionNumber,
    abyssVersionNumber,
  } from "#lib/stores/versions.js";
  import { assignmentKeyFor, createMemo } from "#lib/boards/board-solutions.js";
  import {
    ENDGAME_MODES,
    buildEndgameBoard,
    type EndgameBoardView,
  } from "#lib/boards/endgame-board.js";
  import { everyoneOwned } from "#lib/boards/no-roster.js";
  import { hasPins, pinTeam, pinsKey } from "#lib/boards/board-pins.js";
  import type { SlotPins } from "#lib/boards/solver.js";
  import {
    STYGIAN_BOARD_SLOTS,
    cheapClearsRequestKey,
    clearVideoPairs,
    clearVideosResetKey,
    slotClearTime,
    slotClearVideos,
    stygianBoardStatus,
    stygianEndgameSolver,
    stygianBossIds,
    stygianSlotEnemies,
    stygianSolutionsKey,
    type StygianBoardSlot as Slot,
    type StygianBoardSolution,
  } from "#lib/boards/stygian-board.js";
  import Surface from "#lib/ui/components/Surface.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import Button from "#lib/ui/components/Button.svelte";
  import Select from "#lib/ui/components/Select.svelte";
  import BoardHead from "#lib/ui/components/endgame-board/BoardHead.svelte";
  import BoardStatus from "#lib/ui/components/stygian-solution-board/BoardStatus.svelte";
  import FieldColumn from "#lib/ui/components/stygian-solution-board/FieldColumn.svelte";
  import PullsCta from "#lib/ui/components/stygian-solution-board/PullsCta.svelte";
  import SlotOffers from "#lib/ui/components/endgame-board/SlotOffers.svelte";
  import SlotCard from "#lib/ui/components/endgame-board/SlotCard.svelte";
  import FieldLead from "#lib/ui/components/stygian-solution-board/FieldLead.svelte";
  import {
    STYGIAN_CHEAP_CLEARS_DEFAULT_MAX_COST,
    STYGIAN_CHEAP_CLEARS_DIFFICULTY,
    STYGIAN_SOLVER_MODE_HELP,
    STYGIAN_SOLVER_MODE_OPTIONS_RELEASE,
    toStygianSolverModeRelease,
    type Character,
    type StygianClearVideo,
    type StygianCheapClearRow,
  } from "#lib/definitions.js";
  import { STYGIAN_C0R0_CLEAR_MAX_COST } from "#lib/boards/team-cost.js";
  import { rosterPath } from "#lib/ui/nav-links.js";
  import {
    ensureClearVideos,
    getClearVideosCached,
  } from "#lib/app/stygian-clear-videos.js";
  import {
    cheapClearsStatus,
    ensureCheapClears,
  } from "#lib/app/stygian-cheap-clears.js";

  const CLEAR_VIDEOS_PAGE = 5;
  /** Inclusive Fearless clear cost cap before ranking by time. */
  const maxCost = STYGIAN_CHEAP_CLEARS_DEFAULT_MAX_COST;
  const clearDifficulty = STYGIAN_CHEAP_CLEARS_DIFFICULTY;
  /**
   * Fetch at least a full baseline span (4 limited 5★s); raise p_max_cost when
   * the ranking cap is higher so the frontier covers that ceiling.
   */
  const cheapClearsFetchMaxCost = Math.max(
    STYGIAN_C0R0_CLEAR_MAX_COST,
    Math.ceil(maxCost),
  );
  const memoBoard = createMemo<EndgameBoardView<StygianBoardSolution> | null>();
  const mode = ENDGAME_MODES.stygian;

  let {
    mapping,
    live = null,
    meta,
  }: {
    mapping: Map<string, Character>;
    live?: LiveStygian | null;
    /** The page's cycle line: beside the title, or above whatever stands in for the board. */
    meta?: Snippet;
  } = $props();

  let newcomer = $derived($showRosterSetup);
  let owned = $derived(
    newcomer
      ? everyoneOwned($charactersOwned, $allTeamsStygian)
      : $charactersOwned,
  );
  let enemies = $derived(live?.enemies ?? $stygianEnemiesBoard);
  let storedSolverMode = $derived($displayPreferences.stygianSolverMode);
  let solverMode = $derived(
    live ? "video-c0r0" : toStygianSolverModeRelease(storedSolverMode),
  );
  let videoClearsMode = $derived(solverMode === "video-c0r0");
  let needsCheapClears = $derived(videoClearsMode || solverMode === "hybrid");
  /** Why a video-clears field is empty; undefined falls back to the default. */
  function emptyMessage(slot: Slot): string | undefined {
    if (live)
      return liveFieldMessage(live.enemies[slot].hasClears, cheapStatus);
    const id = enemies?.[slot]?.id;
    const cleared = $stygianClearedBossesBoard;
    if (!videoClearsMode || id == null || !cleared) return undefined;
    return liveFieldMessage(cleared.includes(id), cheapStatus);
  }
  let boards = $derived(staticBoardsView($staticBoardsPhase));

  $effect(() => {
    ensureStaticBoards({ refreshLive: true }).catch(() => {});
    // Versions seed from layout / static boards — don't POST /api/teams with -1.
    // Re-subscribe when boards settle so we retry after setVersionNumbers.
    // Wait for roster seed too: an empty character list is the all-teams sentinel.
    void $staticBoardsPhase;
    if (!$charactersHydrated || live || newcomer) return;
    if (abyssVersionNumber < 0 || stygianVersionNumber < 0) return;
    ensureTeamsOwned($charactersOwned).catch(console.error);
  });

  async function retryTeamsOwned() {
    try {
      await ensureTeamsOwned($charactersOwned);
    } catch {
      // teamsOwnedStatus already set
    }
  }

  async function retryStaticBoards() {
    try {
      await ensureStaticBoards({ force: true });
    } catch {
      // staticBoardsPhase already set
    }
  }

  /** Seats the player fixed; cleared whenever the solver inputs change. */
  let pins = $state<SlotPins>({});
  let clearVideosRevision = $state(0);
  let clearVideosShown = $state<Partial<Record<Slot, number>>>({});
  type CheapClearsFetch =
    | { phase: "idle" }
    | { phase: "loading"; key: string }
    | { phase: "settled"; key: string; rows: StygianCheapClearRow[] }
    | { phase: "failed"; key: string };
  let cheapClearsFetch = $state<CheapClearsFetch>({ phase: "idle" });
  let cheapClearsAttempt = $state(0);
  let cheapClearsRequest = 0;

  let hasOwnedCharacters = $derived(
    owned.some((character) => character.isOwned),
  );

  let cheapBoardVersion = $derived.by(() => {
    // Phase updates when the retained board is replaced, after its version.
    void $staticBoardsPhase;
    return rosterBoardVersions().stygian;
  });

  let cheapRequestKey = $derived.by(() => {
    void $staticBoardsPhase;
    return cheapClearsRequestKey({
      boardVersion: live ? "schedule:" + live.scheduleId : cheapBoardVersion,
      difficulty: clearDifficulty,
      fetchMaxCost: cheapClearsFetchMaxCost,
      board: enemies,
      owned,
      attempt: cheapClearsAttempt,
    });
  });

  let cheapStatus = $derived(
    cheapClearsStatus({
      active:
        needsCheapClears &&
        hasOwnedCharacters &&
        boards.kind === "board" &&
        stygianVersionNumber >= 0,
      bossCount: stygianBossIds(enemies).length,
      fetch: cheapClearsFetch.phase,
      fetchKey: cheapClearsFetch.phase === "idle" ? null : cheapClearsFetch.key,
      requestKey: cheapRequestKey,
      rowCount:
        cheapClearsFetch.phase === "settled" ? cheapClearsFetch.rows.length : 0,
    }),
  );

  let settledRows = $derived(
    cheapClearsFetch.phase === "settled" ? cheapClearsFetch.rows : null,
  );

  function retryCheapClears() {
    cheapClearsAttempt += 1;
  }

  $effect(() => {
    const active =
      needsCheapClears &&
      hasOwnedCharacters &&
      boards.kind === "board" &&
      stygianVersionNumber >= 0;
    const roster = owned;
    const ids = stygianBossIds(enemies);
    const key = cheapRequestKey;
    // Version ints update when boards apply — phase is the reactive hook.
    void $staticBoardsPhase;
    if (!active || ids.length < 3) return;

    const current = untrack(() => cheapClearsFetch);
    if (current.phase !== "idle" && current.key === key) return;

    const id = ++cheapClearsRequest;
    cheapClearsFetch = { phase: "loading", key };
    ensureCheapClears({
      owned: roster,
      stygianVersion: cheapBoardVersion,
      scheduleId: live?.scheduleId,
      enemyIds: ids,
      maxCost: cheapClearsFetchMaxCost,
      difficulty: clearDifficulty,
    })
      .then((rows) => {
        if (cheapClearsRequest !== id) return;
        cheapClearsFetch = { phase: "settled", key, rows };
      })
      .catch(() => {
        if (cheapClearsRequest !== id) return;
        cheapClearsFetch = { phase: "failed", key };
      });
  });

  let needsOwnedTeams = $derived(
    (solverMode === "yshelper" || solverMode === "hybrid") &&
      hasOwnedCharacters &&
      !newcomer,
  );

  let solveInput = $derived.by(() => {
    if (needsOwnedTeams && $teamsOwnedStatus !== "ready") return null;
    return {
      liveScheduleId: live?.scheduleId,
      solverMode,
      maxCost,
      owned,
      ownedTeams: newcomer ? $allTeamsStygian : $teamsOwnedStygian,
      allTeams: $allTeamsStygian,
      mapping,
      slotEnemies: stygianSlotEnemies(enemies),
      cheapStatus,
      settledRows,
    };
  });

  let solveKey = $derived(solveInput ? stygianSolutionsKey(solveInput) : "");

  // New roster, cycle or solver mode: start again from the best board.
  $effect(() => {
    void solveKey;
    untrack(() => {
      if (hasPins(pins)) pins = {};
    });
  });

  let view = $derived.by(() => {
    const input = solveInput;
    if (!input) return null;
    const pinned = pins;
    return memoBoard(`${solveKey}#${pinsKey(pinned)}`, () => {
      const solver = stygianEndgameSolver(input);
      return solver ? buildEndgameBoard(solver, pinned) : null;
    });
  });

  let outcome = $derived<"board" | "none">(view?.current ? "board" : "none");
  let solution = $derived(view?.current);
  let changed = $derived(hasPins(view?.pins ?? {}));

  function useTeam(slot: Slot, teamKey: string) {
    pins = pinTeam(view?.pins ?? {}, slot, teamKey, view?.best);
  }

  // Reset "show more" when the seated teams or difficulty change.
  let clearVideosReset = $derived(
    clearVideosResetKey(solution, clearDifficulty),
  );

  $effect(() => {
    void clearVideosReset;
    clearVideosShown = {};
  });

  $effect(() => {
    const sol = solution;
    const board = enemies;
    if (!sol || !board) return;

    const pairs = clearVideoPairs(sol, board);
    if (pairs.length === 0) return;

    const ac = new AbortController();
    ensureClearVideos(pairs, ac.signal)
      .then(() => {
        clearVideosRevision += 1;
      })
      .catch(() => {
        /* leave cache empty; UI stays quiet */
      });

    return () => ac.abort();
  });

  let loading = $derived(!$charactersHydrated || boards.kind === "loading");
  /** Nothing to show a new player: not even the season's most used teams. */
  let noTeams = $derived(newcomer && !live && $allTeamsStygian.length === 0);
  let title = $derived(
    !newcomer
      ? "Best board"
      : videoClearsMode
        ? "Fastest clears"
        : solverMode === "hybrid"
          ? "Popular teams"
          : "Most used teams",
  );
  let showsBoard = $derived(
    !$rosterLoadFailed && !loading && boards.kind !== "empty-error" && !noTeams,
  );
  let waitingForOwned = $derived(
    needsOwnedTeams &&
      ($teamsOwnedStatus === "idle" || $teamsOwnedStatus === "loading"),
  );
  let ownedTeamsFailed = $derived(
    needsOwnedTeams && $teamsOwnedStatus === "error",
  );
  let boardStatus = $derived(
    stygianBoardStatus({
      ownedTeamsFailed,
      waitingForOwned,
      needsCheapClears,
      cheapStatus,
      outcome,
    }),
  );

  function assignmentKey(slot: Slot): string {
    return assignmentKeyFor(solution, slot);
  }

  function clearsForSlot(slot: Slot): StygianClearVideo[] {
    void clearVideosRevision;
    return slotClearVideos(
      solution,
      enemies,
      slot,
      clearDifficulty,
      getClearVideosCached,
    );
  }

  function timeForSlot(slot: Slot): number | null {
    return slotClearTime({
      solution,
      board: enemies,
      slot,
      rows: settledRows,
      solverMode,
      maxCost,
      mapping,
    });
  }

  function clearsShownLimit(slot: Slot): number {
    return clearVideosShown[slot] ?? CLEAR_VIDEOS_PAGE;
  }

  function showMoreClears(slot: Slot) {
    clearVideosShown[slot] = clearsShownLimit(slot) + CLEAR_VIDEOS_PAGE;
  }
</script>

{#snippet liveNote()}
  Usage rate and Balanced will return when usage data arrives.
{/snippet}

{#if boards.kind === "board" && boards.notice && !loading}
  {#if boards.notice === "stale"}
    <p class="page-meta">Showing the previous cycle.</p>
  {/if}
  <Button variant="secondary" onclick={retryStaticBoards}>Try again</Button>
{/if}

{#if !showsBoard}{@render meta?.()}{/if}

{#if $rosterLoadFailed}
  <RosterLoadError />
{:else if loading}
  <LoadingState />
{:else if boards.kind === "empty-error"}
  <EmptyState message="Could not load Stygian teams right now.">
    {#snippet action()}
      <Button variant="secondary" onclick={retryStaticBoards}>Try again</Button>
    {/snippet}
  </EmptyState>
{:else if noTeams}
  <EmptyState
    message="Set up your roster to find Stygian clears that match what you own."
  >
    {#snippet action()}
      <PullsCta href={rosterPath}>Configure roster</PullsCta>
    {/snippet}
  </EmptyState>
{:else}
  <div class="solution-board">
    <BoardHead
      {title}
      {changed}
      {newcomer}
      onreset={() => (pins = {})}
      {meta}
      note={live ? liveNote : undefined}
    >
      {#snippet actions()}
        {#if live}
          <span class="page-meta">Video clears</span>
        {:else}
          <Select
            aria-label="Stygian solution source"
            fit="value"
            options={STYGIAN_SOLVER_MODE_OPTIONS_RELEASE.map((option) => ({
              ...option,
              description: STYGIAN_SOLVER_MODE_HELP[option.value],
            }))}
            bind:value={
              () => solverMode,
              (value) => setDisplayPreferences({ stygianSolverMode: value })
            }
          />
        {/if}
      {/snippet}
    </BoardHead>

    {#if boardStatus !== "board" && !(live && boardStatus === "none")}
      <Surface flush>
        <BoardStatus
          status={boardStatus}
          {solverMode}
          {newcomer}
          onretryteams={retryTeamsOwned}
          onretryclears={retryCheapClears}
        />
      </Surface>
    {/if}
    {#if boardStatus === "board" || live || (videoClearsMode && boardStatus === "none")}
      <div class="board-body">
        {#each STYGIAN_BOARD_SLOTS as slot (slot)}
          {@const time = videoClearsMode ? timeForSlot(slot) : null}
          {@const clears = clearsForSlot(slot)}
          {@const assignment = solution?.assignments.find(
            (a) => a.slot === slot,
          )}
          <SlotCard slotKey={slot} active={view?.marks[slot]?.state === "pick"}>
            {#key assignmentKey(slot)}
              <FieldColumn
                {slot}
                enemy={enemies?.[slot]}
                {assignment}
                emptyMessage={emptyMessage(slot)}
                mark={view?.marks[slot]}
                {mapping}
              />
            {/key}
            <SlotOffers
              slotKey={slot}
              label={mode.slotLabel[slot] ?? slot}
              alternatives={view?.alternatives[slot] ?? []}
              slotShort={mode.slotShort}
              {mapping}
              onuse={(teamKey) => useTeam(slot, teamKey)}
            >
              {#snippet lead()}
                <FieldLead
                  slotKey={slot}
                  team={live ? undefined : assignment?.team}
                  {time}
                  {clears}
                  limit={clearsShownLimit(slot)}
                  {newcomer}
                  onshowmore={() => showMoreClears(slot)}
                />
              {/snippet}
            </SlotOffers>
          </SlotCard>
        {/each}
      </div>
    {/if}
  </div>

  {#if solution?.isFallback && solution.neededCharacters.length > 0}
    <p class="fallback-note">
      {#if videoClearsMode}
        No {clearDifficulty} clears for your roster. Try hard or menacing.
      {:else}
        Your roster can't fill every field. Missing characters are marked.
      {/if}
    </p>
  {/if}
{/if}

<style>
  .solution-board {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .board-body {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-3);
    align-items: start;
  }

  @media (min-width: 1024px) {
    .board-body {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .fallback-note {
    font-size: var(--text-xs);
    text-align: center;
    color: var(--foreground-mid);
    line-height: 1.45;
  }
</style>
