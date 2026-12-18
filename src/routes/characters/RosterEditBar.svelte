<script lang="ts">
  /**
   * The gallery's roster controls. Resting: the "N shown" line plus an
   * "Edit roster" button (and, for a newcomer who never saved one, a
   * one-time tip pointing at it). Editing: a tinted bar that says what a tap
   * does, with bulk add / remove for what's shown. Its end is the mode's
   * one exit: Done while nothing changed, Cancel / Save once something has
   * (the page hides the floating save bar meanwhile, until this bar scrolls
   * out of view — see `inView`). Saving leaves the mode.
   */
  import { browser } from "$app/env";

  let {
    editing = $bindable(false),
    inView = $bindable(true),
    shownCount,
    ownedCount,
    totalCount,
    newcomer,
    onAddShown,
    onRemoveShown,
    changedCount,
    saving,
    onSave,
    onCancel,
  }: {
    editing?: boolean;
    /** Whether the editing bar is visible below the fixed nav. */
    inView?: boolean;
    shownCount: number;
    ownedCount: number;
    totalCount: number;
    /** No roster saved yet, signed in or here. */
    newcomer: boolean;
    onAddShown: () => void;
    onRemoveShown: () => void;
    changedCount: number;
    saving: boolean;
    /** Resolves true when everything saved. */
    onSave: () => Promise<boolean>;
    onCancel: () => void;
  } = $props();

  let editBar = $state<HTMLElement>();

  $effect(() => {
    const el = editBar;
    if (!el) {
      inView = true;
      return;
    }
    // The fixed nav covers the top of the viewport: count that as gone.
    const nav =
      parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue(
          "--nav-height",
        ),
      ) * parseFloat(getComputedStyle(document.documentElement).fontSize) || 72;
    const observer = new IntersectionObserver(
      ([entry]) => (inView = entry.isIntersecting),
      { rootMargin: `-${Math.round(nav)}px 0px 0px 0px` },
    );
    observer.observe(el);
    return () => observer.disconnect();
  });

  async function save() {
    if (await onSave()) editing = false;
  }

  function cancel() {
    onCancel();
    editing = false;
  }

  const TIP_KEY = "lk:roster-tip-dismissed";
  let tipDismissed = $state(browser ? readTipDismissed() : true);
  let showTip = $derived(!editing && !tipDismissed && newcomer);

  function readTipDismissed(): boolean {
    try {
      return localStorage.getItem(TIP_KEY) === "1";
    } catch {
      return false; // Storage blocked.
    }
  }

  function dismissTip() {
    tipDismissed = true;
    try {
      localStorage.setItem(TIP_KEY, "1");
    } catch {
      // Private mode / full storage: the tip just shows again next visit.
    }
  }

  function startEditing() {
    dismissTip();
    editing = true;
  }
</script>

{#if editing}
  <div
    class="edit-bar"
    role="region"
    aria-label="Editing roster"
    bind:this={editBar}
  >
    <span class="edit-state">
      <span class="edit-dot" aria-hidden="true"></span>Editing roster
    </span>
    <span class="edit-hint">Tap a character to add or remove it</span>
    <span class="edit-spacer"></span>
    <span class="edit-count" aria-live="polite"
      ><b>{ownedCount}</b> / {totalCount} owned</span
    >
    <button type="button" class="bar-btn" onclick={onAddShown}
      >Add all shown</button
    >
    <button type="button" class="bar-btn" onclick={onRemoveShown}
      >Remove all shown</button
    >
    <span class="bar-exit">
      {#if changedCount > 0 || saving}
        <button
          type="button"
          class="bar-btn bar-cancel"
          disabled={saving}
          onclick={cancel}>Cancel</button
        >
        <button
          type="button"
          class="bar-btn bar-save"
          disabled={saving}
          onclick={save}
          >{saving
            ? "Saving…"
            : `Save ${changedCount} change${changedCount === 1 ? "" : "s"}`}</button
        >
      {:else}
        <button
          type="button"
          class="bar-btn bar-done"
          onclick={() => (editing = false)}>Done</button
        >
      {/if}
    </span>
  </div>
{:else}
  <div class="rest-row">
    <p class="page-meta">{shownCount} shown</p>
    <div class="edit-anchor">
      <button
        type="button"
        class="edit-open"
        class:highlight={showTip}
        aria-describedby={showTip ? "roster-tip" : undefined}
        onclick={startEditing}
      >
        <span aria-hidden="true">✎</span> Edit roster
        <span class="edit-open-count">{ownedCount} / {totalCount}</span>
      </button>
      {#if showTip}
        <div class="tip" id="roster-tip" role="note">
          <span class="tip-arrow" aria-hidden="true"></span>
          <p class="tip-title">Choose the characters you own</p>
          <p class="tip-text">
            Your teams, pulls and builds are based on them.
          </p>
          <div class="tip-actions">
            <a class="tip-import" href="/settings#import">or import from GOOD</a
            >
            <span class="tip-buttons">
              <button type="button" class="tip-later" onclick={dismissTip}
                >Later</button
              >
              <button type="button" class="tip-start" onclick={startEditing}
                >Start editing</button
              >
            </span>
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  /* ── Resting row ── */
  .rest-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .edit-anchor {
    position: relative;
  }

  .edit-open,
  .bar-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    height: 2.25rem;
    padding: 0 0.85rem;
    border-radius: var(--radius-md);
    background: var(--control-fill);
    color: var(--foreground-color);
    font-size: var(--text-sm);
    font-weight: 600;
    cursor: pointer;
    transition: var(--control-transition);
  }

  .edit-open:hover,
  .bar-btn:hover {
    background: var(--control-fill-hover);
  }

  .edit-open:focus-visible,
  .bar-btn:focus-visible,
  .tip button:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  /* Silver ring (ADR-0012) so it reads as this page's own control. */
  .edit-open {
    box-shadow: inset 0 0 0 1px rgb(220 224 230 / 0.45);
  }

  .edit-open.highlight {
    box-shadow:
      inset 0 0 0 1px rgb(220 224 230 / 0.6),
      0 0 0 4px rgb(220 224 230 / 0.14);
  }

  .edit-open-count {
    color: var(--foreground-mid);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  /* ── One-time tip (app.css --tip-*) ── */
  .tip {
    position: absolute;
    top: calc(100% + 0.75rem);
    right: 0;
    z-index: 30;
    width: min(19rem, calc(100vw - 2rem));
    padding: 1rem 1.1rem;
    border-radius: var(--tip-radius);
    background: var(--tip-bg);
    color: var(--tip-fg);
    box-shadow: var(--tip-shadow);
    font-size: var(--text-sm);
    line-height: 1.5;
  }

  .tip-arrow {
    position: absolute;
    top: -6px;
    right: 3.5rem;
    width: 12px;
    height: 12px;
    border-radius: 2px;
    background: var(--tip-bg);
    transform: rotate(45deg);
  }

  .tip-title {
    margin: 0 0 0.25rem;
    font-family: var(--font-display);
    font-size: var(--text-base);
    font-weight: 700;
  }

  .tip-text {
    margin: 0;
  }

  .tip-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin-top: 0.75rem;
  }

  .tip-import {
    color: color-mix(in srgb, var(--tip-fg) 70%, transparent);
    font-size: var(--text-xs);
    text-decoration: underline;
  }

  .tip-buttons {
    display: flex;
    flex: none;
    gap: 0.4rem;
  }

  .tip-later,
  .tip-start {
    height: 1.9rem;
    padding: 0 0.8rem;
    border-radius: var(--radius-md);
    font-size: var(--text-xs);
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
    transition: var(--control-transition);
  }

  .tip-later {
    background: transparent;
    color: var(--tip-fg);
  }

  .tip-later:hover {
    background: color-mix(in srgb, var(--tip-fg) 8%, transparent);
  }

  .tip-start {
    background: var(--tip-fg);
    color: var(--tip-bg);
  }

  /* ── Editing bar ── */
  .edit-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.6rem;
    border-radius: var(--radius-lg);
    background: color-mix(in srgb, #5eb8f5 9%, transparent);
    box-shadow: inset 0 0 0 1px rgb(220 224 230 / 0.35);
    font-size: var(--text-sm);
  }

  .edit-state {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding-left: 0.35rem;
    font-weight: 700;
  }

  .edit-dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 999px;
    background: #5eb8f5;
  }

  .edit-hint {
    color: var(--foreground-mid);
  }

  .edit-spacer {
    flex: 1;
  }

  .edit-count {
    margin-right: 0.35rem;
    color: var(--foreground-mid);
    font-variant-numeric: tabular-nums;
  }

  .edit-count b {
    color: var(--foreground-color);
  }

  .bar-done,
  .bar-done:hover {
    background: var(--foreground-color);
    color: var(--background-color);
    font-weight: 700;
  }

  .bar-exit {
    display: inline-flex;
    gap: 0.4rem;
    margin-left: 0.25rem;
    padding-left: 0.65rem;
    border-left: 1px solid rgb(220 224 230 / 0.2);
  }

  .bar-cancel {
    background: transparent;
  }

  /* The mode's one primary action (ADR-0012: gold fill, dark text). */
  .bar-save,
  .bar-save:hover {
    background: var(--accent-1);
    color: var(--background-color);
    font-weight: 700;
  }

  .bar-save:hover:not(:disabled) {
    background: var(--accent-2);
  }

  .bar-btn:disabled {
    cursor: default;
    opacity: 0.7;
  }

  /* Phone: the bulk buttons share a row and the exit gets its own. */
  @media (max-width: 40rem) {
    .edit-hint {
      display: none;
    }

    .edit-bar .bar-btn {
      flex: 1;
      justify-content: center;
      white-space: nowrap;
    }

    .bar-exit {
      flex-basis: 100%;
      margin-left: 0;
      padding-left: 0;
      border-left: 0;
    }
  }
</style>
