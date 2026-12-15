<script lang="ts">
  /**
   * A slot card's footer (ADR-0014): the slot's own details on the left
   * (`lead`), "Other teams · N" on the right, opening the list in a tray
   * inside the card on wider screens and a bottom sheet on phones. Every
   * listed team keeps the rest of the board complete; clicking one pins it.
   * Plain `click`, not `pointerdown`: these open and close an overlay, and a
   * pointerdown toggle would let the trailing click land on what's beneath.
   */
  import type { Snippet } from "svelte";
  import { MediaQuery } from "svelte/reactivity";
  import ModalSheet from "#lib/ui/components/ModalSheet.svelte";
  import Team from "#lib/ui/components/Team.svelte";
  import IconChevronDown from "#lib/ui/icons/IconChevronDown.svelte";
  import IconStar from "#lib/ui/icons/IconStar.svelte";
  import {
    seatFor,
    type PinSeat,
    type SlotAlternative,
  } from "#lib/boards/board-pins.js";
  import type { AbyssTeam, Character, StygianTeam } from "#lib/definitions.js";

  type Alternative = SlotAlternative<PinSeat<AbyssTeam | StygianTeam>>;

  let {
    slotKey,
    label,
    alternatives,
    slotShort,
    mapping,
    onuse,
    lead,
  }: {
    slotKey: string;
    /** Slot heading, e.g. "Field 2". */
    label: string;
    alternatives: Alternative[];
    slotShort: Record<string, string>;
    mapping: Map<string, Character>;
    onuse: (teamKey: string) => void;
    /** Left side of the footer row: clear time, videos, usage. */
    lead?: Snippet;
  } = $props();

  const phone = new MediaQuery("max-width: 640px");
  const trayId = $props.id();
  let open = $state(false);
  let others = $derived(alternatives.filter((alt) => !alt.inUse).length);
  /** In-card tray instead of the sheet (desktop only, `?offers=tray`). */
  let useTray = $derived(!phone.current);
  let trayOpen = $derived(open && useTray);

  function toggle() {
    open = !open;
  }

  /** Sheet slide-out; the re-solve waits for it so the close doesn't stutter. */
  const SHEET_CLOSE_MS = 240;

  function use(alt: Alternative) {
    const key = alt.team.team_key;
    open = false;
    if (!key) return;
    if (useTray) onuse(key);
    else setTimeout(() => onuse(key), SHEET_CLOSE_MS);
  }

  function changesLabel(alt: Alternative): string {
    return `Changes ${alt.changes.map((other) => slotShort[other] ?? other).join(" + ")}`;
  }
</script>

{#snippet list()}
  <ul class="offers-list">
    {#each alternatives as alt, index (alt.team.team_key)}
      <li class="offer" class:offer-in-use={alt.inUse}>
        <!-- Team and button share one row the portraits' height, so every
             button lines up; the caption sits below the whole row. -->
        <div class="offer-main">
          <div class="offer-team">
            {#if index === 0}
              <span
                class="offer-best"
                role="img"
                aria-label="Best team"
                title="Best team for this field"
              >
                <IconStar size={13} filled strokeWidth={1.5} />
              </span>
            {/if}
            <Team
              team={alt.team}
              {mapping}
              missingCharacters={seatFor(alt.board, slotKey)
                ?.missingCharacters ?? []}
            />
          </div>
          {#if alt.inUse}
            <span class="offer-btn offer-btn-in-use">In use</span>
          {:else}
            <button
              type="button"
              class="offer-btn"
              aria-label={`Use this team for ${label}`}
              onclick={() => use(alt)}>Use</button
            >
          {/if}
        </div>
        {#if alt.changes.length > 0}
          <span class="offer-note">{changesLabel(alt)}</span>
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<div class="slot-footer">
  <div class="slot-lead">{@render lead?.()}</div>
  {#if others > 0}
    <button
      type="button"
      class="offers-toggle"
      aria-expanded={open}
      aria-controls={useTray ? trayId : undefined}
      onclick={toggle}
    >
      {trayOpen ? "Hide" : `Other teams · ${others}`}
      <IconChevronDown size={12} strokeWidth={2.25} />
    </button>
  {/if}
</div>

{#if trayOpen}
  <div
    id={trayId}
    class="offers-tray"
    role="region"
    aria-label="Other teams for {label}"
  >
    {@render list()}
  </div>
{/if}

{#if !useTray && others > 0}
  <ModalSheet
    {open}
    onclose={() => (open = false)}
    size="bottom"
    label="Other teams for {label}"
    closeOnNavigate
  >
    {#snippet head()}
      <h2 class="sheet-title">Other teams · {label}</h2>
    {/snippet}
    {@render list()}
  </ModalSheet>
{/if}

<style>
  .slot-footer {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    min-height: 3.5rem;
    margin-top: auto;
    padding: 0.625rem 0.625rem 0.75rem 0.875rem;
    box-sizing: border-box;
  }

  .slot-lead {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    min-width: 0;
    white-space: nowrap;
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    color: var(--foreground-mid);
  }

  .offers-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    height: 2.125rem;
    margin-left: auto;
    padding: 0 0.625rem;
    border: 0;
    border-radius: 0.5rem;
    background: transparent;
    color: var(--foreground-color);
    font-size: var(--text-xs);
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    transition: var(--control-transition);
  }

  .offers-toggle:hover,
  .offers-toggle[aria-expanded="true"] {
    background: rgb(255 255 255 / 0.08);
  }

  .offers-toggle :global(svg) {
    transition: transform var(--control-duration) var(--control-ease);
  }

  .offers-toggle[aria-expanded="true"] :global(svg) {
    transform: rotate(180deg);
  }

  .offers-tray {
    padding: 0.5rem;
    border-top: 1px solid rgb(255 255 255 / 0.1);
    background: rgb(255 255 255 / 0.02);
  }

  .offers-list {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .offer {
    padding: 0.375rem;
    border-radius: 0.625rem;
  }

  .offer-main {
    display: flex;
    align-items: stretch;
    gap: 0.375rem;
  }

  .offer-in-use {
    background: rgb(255 255 255 / 0.06);
  }

  .offer-team {
    position: relative;
    flex: 1 1 0;
    min-width: 0;
  }

  .offer-note {
    display: flex;
    gap: 0.375rem;
    margin-top: 0.375rem;
    font-size: 0.75rem;
    line-height: 1;
    color: var(--foreground-mid);
  }

  /* "Best" as a small cream star badge on the team's corner, not a line. */
  .offer-best {
    position: absolute;
    top: -0.3125rem;
    left: -0.3125rem;
    z-index: 3;
    display: grid;
    place-items: center;
    width: 1.375rem;
    height: 1.375rem;
    border-radius: 999px;
    color: var(--background-color);
    background: var(--foreground-color);
    box-shadow: 0 0 0 2px var(--background-mid);
  }


  /* Narrow and tall: the button costs the team as little width as possible. */
  .offer-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 3.25rem;
    padding: 0;
    border: 0;
    border-radius: 0.5rem;
    font-size: var(--text-xs);
    font-weight: 600;
    color: var(--foreground-color);
    background: var(--control-fill-hover);
    cursor: pointer;
    transition: var(--control-transition);
  }

  button.offer-btn:hover {
    background: rgb(255 255 255 / 0.18);
  }

  button.offer-btn:focus-visible {
    outline: 2px solid var(--foreground-color);
    outline-offset: 2px;
  }

  /* ADR-0012: selected = cream fill, dark text. */
  .offer-btn-in-use {
    color: var(--background-color);
    background: var(--foreground-color);
    cursor: default;
  }

  .sheet-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-sm);
    font-weight: 600;
    letter-spacing: var(--tracking-title);
    text-transform: uppercase;
    color: var(--foreground-color);
  }
</style>
