<script lang="ts">
  /**
   * The gallery's roster controls. Resting: how many a filter leaves, and an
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
    <button type="button" class="control bar-btn" onclick={onAddShown}
      >Add all shown</button
    >
    <button type="button" class="control bar-btn" onclick={onRemoveShown}
      >Remove all shown</button
    >
    <span class="bar-exit">
      {#if changedCount > 0 || saving}
        <button
          type="button"
          class="control bar-btn bar-cancel"
          disabled={saving}
          onclick={cancel}>Cancel</button
        >
        <button
          type="button"
          class="control control-primary bar-btn"
          disabled={saving}
          onclick={save}
          >{saving
            ? "Saving…"
            : `Save ${changedCount} change${changedCount === 1 ? "" : "s"}`}</button
        >
      {:else}
        <button
          type="button"
          class="control bar-btn bar-done"
          onclick={() => (editing = false)}>Done</button
        >
      {/if}
    </span>
  </div>
{:else}
  <div class="rest-row">
    {#if shownCount !== totalCount}
      <p class="page-meta shown">{shownCount} shown</p>
    {/if}
    <div class="edit-anchor">
      <button
        type="button"
        class="control edit-open"
        class:highlight={showTip}
        aria-describedby={showTip ? "roster-tip" : undefined}
        onclick={startEditing}
      >
        <span class="edit-icon" aria-hidden="true">✎</span>
        <span>Edit<span class="edit-what">&nbsp;roster</span></span>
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
    justify-content: flex-end;
    gap: var(--space-3);
  }

  .shown {
    margin-right: auto;
    white-space: nowrap;
  }

  .edit-anchor {
    position: relative;
  }

  /* CharacterFilterBar lays these out in its toolbar: the button at the end
     of the row, the count below the filters. */
  @media (max-width: 1023px) {
    .rest-row {
      display: contents;
    }

    .edit-anchor {
      order: 1;
      margin-left: auto;
    }

    .shown {
      order: 3;
      flex-basis: 100%;
    }
  }

  .edit-open:focus-visible,
  .bar-btn:focus-visible,
  .tip button:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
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

  /* Phone: only the words fit beside Filters and Sort; the count is still
     read out, and the editing bar shows it. */
  @media (max-width: 32rem) {
    .edit-icon {
      display: none;
    }

    .edit-open {
      padding-inline: 0.7rem;
    }

    .edit-open-count {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .tip-arrow {
      right: 2.5rem;
    }
  }

  @media (max-width: 23.4rem) {
    .edit-open {
      padding-inline: 0.55rem;
    }

    .edit-what {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .tip-arrow {
      right: 1rem;
    }
  }

  /* ── Editing bar ── */
  .edit-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.6rem;
    border-radius: var(--radius-lg);
    background: var(--surface-selected);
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
    background: var(--display-color);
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
  .bar-done:hover:not(:disabled) {
    background: var(--display-color);
    color: var(--display-ink);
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
