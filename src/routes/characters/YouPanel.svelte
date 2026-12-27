<script lang="ts">
  /**
   * "You" tab: the user's roster entry for this character, kept apart from
   * the character facts in the header. The Enka build card shows the
   * character as it is; the quick editor below is how you change it. Edits
   * go into the page's roster draft and the page's save bar saves them.
   */
  import { rosterLoadFailed, charactersHydrated } from "#lib/stores/roster.js";
  import RosterLoadError from "#lib/ui/components/RosterLoadError.svelte";
  import LoadingState from "#lib/ui/components/LoadingState.svelte";
  import RosterBuildCard from "#lib/ui/components/RosterBuildCard.svelte";
  import RosterQuickProgress from "#lib/ui/components/RosterQuickProgress.svelte";
  import TravelerElements from "./TravelerElements.svelte";
  import type { RosterDraft } from "#lib/app/roster-draft.svelte.js";
  import { useRosterInventory } from "#lib/app/roster-inventory.svelte.js";
  import { rosterBuildViewFromOwned } from "#lib/roster/roster-build-card.js";
  import { isTravelerNameId } from "#lib/roster/traveler-elements.js";
  import type { CharacterOwned, RosterProgress } from "#lib/definitions.js";

  let {
    character,
    name,
    roster,
  }: {
    character: CharacterOwned | undefined;
    name: string;
    roster: RosterDraft;
  } = $props();

  const inventory = useRosterInventory();
  let owned = $derived(!!character?.isOwned);
  /** Unowned characters render the same view as a preview of adding them. */
  let view = $derived(
    character
      ? rosterBuildViewFromOwned(
          { ...character, isOwned: true },
          inventory.weapons,
          inventory.artifacts,
        )
      : null,
  );

  function applyProgress(next: RosterProgress) {
    if (character) roster.setProgress(character.name_id, next);
  }
</script>

<div
  class="you"
  role="tabpanel"
  id="tabpanel-you"
  aria-labelledby="tab-you"
  tabindex="0"
>
  {#if $rosterLoadFailed}
    <RosterLoadError />
  {:else if !$charactersHydrated || !roster.hydrated}
    <!-- An edit made now would be replaced when the stored roster arrives. -->
    <LoadingState variant="pulse" message="Loading roster…" />
  {:else if character}
    <div class="you-bar">
      {#if owned}
        <!-- Reads as a status, acts as a button: hover / focus says what a
             click does ("Following" → "Unfollow" pattern). -->
        <button
          type="button"
          class="you-own"
          aria-pressed="true"
          aria-label="{name} is in your roster. Remove"
          onclick={() => roster.setOwned(character.name_id, false)}
        >
          <span class="you-own-rest"
            ><span aria-hidden="true">✓</span> In your roster</span
          >
          <span class="you-own-act" aria-hidden="true">Remove from roster</span>
        </button>
      {:else}
        <span class="you-status">Not in your roster</span>
      {/if}
    </div>

    {#if view}
      <!-- The card shows the character as it is; the editor below changes
           it. Unowned: the card dims as a preview of adding them. -->
      <div class="you-showcase" class:preview={!owned}>
        <div class="you-stage" inert={!owned}>
          <!-- Same as Settings: the card keeps its full size and scrolls
               sideways when the drawer is narrower than it. -->
          <RosterBuildCard {view} />
        </div>
        {#if !owned}
          <div class="you-add">
            <button
              type="button"
              class="you-add-button"
              onclick={() => roster.setOwned(character.name_id, true)}
            >
              <span aria-hidden="true">+</span> Add {name} to your roster
            </button>
            <span class="you-add-note"
              >Then set their level, constellation and talents.</span
            >
          </div>
        {/if}
      </div>

      {#if owned}
        <section class="you-edit" aria-labelledby="you-edit-title">
          <h3 id="you-edit-title" class="section-title">Update</h3>
          {#if isTravelerNameId(character.name_id)}
            <TravelerElements
              progress={character.progress ?? null}
              onChange={applyProgress}
            />
          {/if}
          <RosterQuickProgress
            nameId={view.kitId}
            progress={character.progress ?? null}
            onChange={applyProgress}
          />
          <p class="section-lede">
            Weapons and artifacts come from a GOOD import.
            <a class="text-link" href="/settings#import">Import</a>
          </p>
        </section>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .you {
    --quick-accent: var(--pane-accent);
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    padding: var(--space-5) var(--space-6) 6rem;
  }

  .you:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  .you-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
  }

  .you-own {
    display: inline-grid;
    padding: 0.4rem 0.85rem;
    border-radius: var(--radius-pill);
    background: var(--control-fill);
    color: var(--foreground-color);
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
    transition: var(--control-transition);
  }

  /* Both labels share one grid cell so the button keeps the wider width. */
  .you-own > span {
    grid-area: 1 / 1;
    text-align: center;
    transition: opacity var(--control-duration) var(--control-ease);
  }

  .you-own-act {
    opacity: 0;
  }

  .you-own:hover,
  .you-own:focus-visible {
    background: var(--control-fill-hover);
  }

  .you-own:hover .you-own-rest,
  .you-own:focus-visible .you-own-rest {
    opacity: 0;
  }

  .you-own:hover .you-own-act,
  .you-own:focus-visible .you-own-act {
    opacity: 1;
  }

  .you-status {
    color: var(--foreground-mid);
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .you-showcase {
    position: relative;
  }

  .you-showcase.preview .you-stage {
    opacity: 0.35;
    filter: saturate(0.6);
    pointer-events: none;
    user-select: none;
  }

  .you-add {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    text-align: center;
  }

  /* The view's one primary action (ADR-0012): gold fill, dark text. */
  .you-add-button {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.7rem 1.4rem;
    border-radius: var(--radius-pill);
    background: var(--accent-1);
    color: var(--background-color);
    font-size: var(--text-base);
    font-weight: 700;
    box-shadow: 0 10px 30px rgb(0 0 0 / 0.45);
    cursor: pointer;
    transition: var(--control-transition);
  }

  .you-add-button:hover {
    background: var(--accent-2);
  }

  .you-add-note {
    padding: 0.2rem 0.6rem;
    border-radius: var(--radius-pill);
    background: rgb(4 13 23 / 0.7);
    color: var(--foreground-color);
    font-size: var(--text-sm);
  }

  .you-own:focus-visible,
  .you-add-button:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  .you-edit {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding-top: var(--space-5);
    border-top: var(--border-width) solid
      color-mix(in srgb, var(--foreground-color) 12%, transparent);
  }

  /* Mirrors Settings' .config-card-stage. */
  .you-stage {
    flex-shrink: 0;
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
    -webkit-overflow-scrolling: touch;
  }
</style>
