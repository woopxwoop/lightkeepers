<script lang="ts">
  /**
   * Abyss build-your-board (ADR-0014): opens on the best board; each half
   * offers other teams that keep the other half complete. Until a new Abyss
   * has usage data, the same board runs on predicted teams (ADR-0024).
   */
  import { untrack } from "svelte";
  import {
    teamsOwned,
    teamsOwnedStatus,
    ensureTeamsOwned,
  } from "#lib/stores/teams.js";
  import {
    allTeamsAbyss,
    abyssEnemiesBoard,
    abyssForecastBoard,
    staticBoardsPhase,
    staticBoardsView,
    ensureStaticBoards,
  } from "#lib/stores/boards.js";
  import {
    abyssVersionNumber,
    stygianVersionNumber,
  } from "#lib/stores/versions.js";
  import {
    charactersOwned,
    charactersHydrated,
    hasSavedRoster,
  } from "#lib/stores/roster.js";
  import { SOLVER_REVISION } from "#lib/boards/solver.js";
  import type { SlotPins } from "#lib/boards/solver.js";
  import {
    assignmentKeyFor,
    boardSlotRate,
    createMemo,
    rosterFingerprint,
    teamsFingerprint,
  } from "#lib/boards/board-solutions.js";
  import {
    abyssEndgameSolver,
    type AbyssBoardSolution,
  } from "#lib/boards/abyss-board.js";
  import {
    ENDGAME_MODES,
    buildEndgameBoard,
    type EndgameBoardView,
  } from "#lib/boards/endgame-board.js";
  import { hasPins, pinTeam, pinsKey } from "#lib/boards/board-pins.js";
  import { ownedNameIds } from "#lib/utils.js";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import EmptyState from "#lib/ui/components/EmptyState.svelte";
  import Button from "#lib/ui/components/Button.svelte";
  import PullsCta from "#lib/ui/components/stygian-solution-board/PullsCta.svelte";
  import SlotOffers from "#lib/ui/components/endgame-board/SlotOffers.svelte";
  import SlotCard from "#lib/ui/components/endgame-board/SlotCard.svelte";
  import HalfColumn from "#lib/ui/components/abyss-solution-board/HalfColumn.svelte";
  import IconChevronDown from "#lib/ui/icons/IconChevronDown.svelte";
  import { handleKeyboardClick, handlePointerAction } from "#lib/ui/pointer.js";
  import type { Character } from "#lib/definitions.js";
  import { resolve } from "$app/paths";
  import { rosterPath } from "#lib/ui/nav-links.js";
  import { authClient } from "#lib/auth-client.js";
  import { needsRosterSetup } from "#lib/roster/roster-setup.js";

  const mode = ENDGAME_MODES.abyss;
  const SLOTS = ["top", "bottom"] as const;
  type Slot = (typeof SLOTS)[number];
  const memoBoard = createMemo<EndgameBoardView<AbyssBoardSolution>>();

  let { mapping }: { mapping: Map<string, Character> } = $props();

  let forecast = $derived($abyssForecastBoard);
  let abyssEnemies = $derived(forecast?.enemies ?? $abyssEnemiesBoard);
  let allTeams = $derived(forecast?.teams ?? $allTeamsAbyss);
  /** The solver drops teams the roster can't build, so a forecast needs no fetch. */
  let ownedTeams = $derived(forecast?.teams ?? $teamsOwned);
  const session = authClient.useSession();

  /** Same gate as the home-page “configure roster first” card. */
  let showRosterSetup = $derived(
    needsRosterSetup({
      sessionPending: $session.isPending,
      hasSavedRoster: $hasSavedRoster,
      sessionData: $session.data,
    }),
  );

  // Meta boards + owned subset — warmed from bootstrap when possible.
  // Child effects can run before the layout seeds the roster. Fetching then
  // posts an empty character list, which the teams RPC treats as "all teams".
  $effect(() => {
    ensureStaticBoards().catch(() => {});
    // Re-subscribe when boards settle so a new cycle refetches owned teams.
    // Versions are module state; don't POST /api/teams with the -1 sentinel.
    void $staticBoardsPhase;
    if (!$charactersHydrated) return;
    if (abyssVersionNumber < 0 || stygianVersionNumber < 0) return;
    if (forecast) return;
    ensureTeamsOwned($charactersOwned).catch(console.error);
  });

  async function retryStaticBoards() {
    try {
      await ensureStaticBoards({ force: true });
    } catch {
      // staticBoardsPhase already set
    }
  }

  async function retryTeamsOwned() {
    try {
      await ensureTeamsOwned($charactersOwned);
    } catch {
      // teamsOwnedStatus already set
    }
  }

  let enemiesExpanded = $state(true);
  /** Halves the player fixed; cleared whenever the solver inputs change. */
  let pins = $state<SlotPins>({});

  let hasOwnedCharacters = $derived(
    $charactersOwned.some((character) => character.isOwned),
  );

  /** A forecast is matched to the roster here, so `/api/teams` can't hold it up. */
  let needsOwnedTeams = $derived(hasOwnedCharacters && !forecast);

  let solveKey = $derived(
    [
      SOLVER_REVISION,
      rosterFingerprint($charactersOwned),
      forecast ? `forecast-${forecast.afterVersion}` : "measured",
      teamsFingerprint(ownedTeams),
      teamsFingerprint(allTeams),
    ].join("|"),
  );

  // New roster or cycle: start again from the best board.
  $effect(() => {
    void solveKey;
    untrack(() => {
      if (hasPins(pins)) pins = {};
    });
  });

  let view = $derived.by(() => {
    if (needsOwnedTeams && $teamsOwnedStatus !== "ready") return null;
    const owned = $charactersOwned;
    const teams = { ownedTeams, allTeams };
    const pinned = pins;
    return memoBoard(`${solveKey}#${pinsKey(pinned)}`, () =>
      buildEndgameBoard(
        abyssEndgameSolver({
          ...teams,
          ownedNames: ownedNameIds(owned),
        }),
        pinned,
      ),
    );
  });

  let solution = $derived(view?.current);
  let changed = $derived(hasPins(view?.pins ?? {}));
  let boards = $derived(staticBoardsView($staticBoardsPhase));
  let loading = $derived(!$charactersHydrated || boards.kind === "loading");
  let waitingForOwned = $derived(
    needsOwnedTeams &&
      ($teamsOwnedStatus === "idle" || $teamsOwnedStatus === "loading"),
  );
  let ownedTeamsFailed = $derived(
    needsOwnedTeams && $teamsOwnedStatus === "error",
  );

  function useTeam(slot: Slot, teamKey: string) {
    pins = pinTeam(view?.pins ?? {}, slot, teamKey, view?.best);
  }

  function toggleEnemies() {
    enemiesExpanded = !enemiesExpanded;
  }
</script>

{#if boards.kind === "board" && boards.notice && !loading}
  {#if boards.notice === "stale"}
    <p class="page-meta">Showing the previous cycle.</p>
  {/if}
  <Button variant="secondary" onclick={retryStaticBoards}>Try again</Button>
{/if}

{#if loading}
  <LoadingState />
{:else if boards.kind === "empty-error"}
  <EmptyState message="Could not load Abyss teams right now.">
    {#snippet action()}
      <Button variant="secondary" onclick={retryStaticBoards}>Try again</Button>
    {/snippet}
  </EmptyState>
{:else if waitingForOwned}
  <LoadingState variant="pulse" message="Matching your roster…" />
{:else if ownedTeamsFailed}
  <EmptyState message="Could not match your roster right now.">
    {#snippet action()}
      <Button variant="secondary" onclick={retryTeamsOwned}>Try again</Button>
    {/snippet}
  </EmptyState>
{:else if showRosterSetup}
  <EmptyState
    message="Set up your roster to find Abyss clears that match what you own."
  >
    {#snippet action()}
      <PullsCta href={rosterPath}>Configure roster</PullsCta>
    {/snippet}
  </EmptyState>
{:else if !solution}
  <EmptyState message="No viable clears for your roster right now.">
    {#snippet action()}
      <PullsCta href={resolve("/tools/pulls")}>See pull suggestions</PullsCta>
    {/snippet}
  </EmptyState>
{:else}
  <div class="solution-board">
    <div class="board-head">
      <span class="eyebrow board-eyebrow"
        >{changed
          ? "Your board"
          : forecast
            ? "Predicted board"
            : "Best board"}</span
      >

      <div class="board-actions">
        {#if changed}
          <Button variant="secondary" onclick={() => (pins = {})}>Reset</Button>
        {/if}
        <button
          type="button"
          class="enemy-toggle"
          aria-expanded={enemiesExpanded}
          aria-controls="abyss-enemies-top abyss-enemies-bottom"
          aria-label={enemiesExpanded ? "Hide enemies" : "Show enemies"}
          onpointerdown={(event) => handlePointerAction(event, toggleEnemies)}
          onclick={(event) => handleKeyboardClick(event, toggleEnemies)}
        >
          <span>Enemies</span>
          <IconChevronDown size={14} strokeWidth={2.25} />
        </button>
      </div>
    </div>

    {#if forecast}
      <p class="forecast-note" role="note">
        <strong>No usage data yet.</strong> Predicted from similar past Abysses.
      </p>
    {/if}

    <div class="board-body">
      {#each SLOTS as slot (slot)}
        {@const assignment = solution.assignments.find((a) => a.slot === slot)}
        <SlotCard slotKey={slot} active={view?.marks[slot]?.state === "pick"}>
          {#key assignmentKeyFor(solution, slot)}
            <HalfColumn
              {slot}
              label={mode.slotLabel[slot] ?? slot}
              chambers={abyssEnemies?.[slot]}
              {enemiesExpanded}
              {assignment}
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
              {#if assignment && !forecast}
                <span
                  >{boardSlotRate(assignment.team, slot).toFixed(0)}% usage in
                  this half</span
                >
              {/if}
            {/snippet}
          </SlotOffers>
        </SlotCard>
      {/each}
    </div>
  </div>

  {#if solution.isFallback && solution.neededCharacters.length > 0}
    <p class="fallback-note">
      No floor 12 clears for your roster. These teams are the closest.
    </p>
  {/if}
{/if}

<style>
  .solution-board {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .board-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .forecast-note {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-color);
    font-size: var(--text-sm);
    line-height: 1.45;
  }

  .board-eyebrow {
    color: var(--foreground-color);
    white-space: nowrap;
  }

  .board-actions {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-shrink: 0;
  }

  /* ADR-0012: neutral control fill, no outline. */
  .enemy-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    height: 1.75rem;
    padding: 0 var(--space-2);
    border: 0;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-mid);
    font-family: var(--font-display);
    font-size: var(--text-xs);
    font-weight: 500;
    transition: var(--control-transition);
  }

  .enemy-toggle:hover {
    color: var(--foreground-color);
    background: var(--control-fill-hover);
  }

  .enemy-toggle :global(svg) {
    transition: transform var(--control-duration) var(--control-ease);
  }

  .enemy-toggle[aria-expanded="true"] :global(svg) {
    transform: rotate(180deg);
  }

  .board-body {
    display: grid;
    grid-template-columns: 1fr;
    gap: var(--space-3);
    align-items: start;
  }

  @media (min-width: 1024px) {
    .board-body {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .fallback-note {
    font-size: var(--text-xs);
    text-align: center;
    color: var(--foreground-mid);
    line-height: 1.45;
  }
</style>
