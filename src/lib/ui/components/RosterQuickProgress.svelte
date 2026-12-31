<script lang="ts">
  /**
   * Quick roster editor: level milestones (level + ascension in one row),
   * constellation icons, talent steppers. Live-updates via `onChange`; the
   * parent owns save. Replaces the old slider fields.
   *
   * Accent for lit / reached states comes from `--quick-accent` (the drawer
   * sets it to the element colour); otherwise cream.
   */
  import type { RosterProgress } from "#lib/definitions.js";
  import {
    cloneRosterProgress,
    DEFAULT_ROSTER_PROGRESS,
    MAX_CONSTELLATION,
  } from "#lib/roster/roster-progress.js";
  import {
    LEVEL_MILESTONES,
    activateConstellation,
    levelMilestonePosition,
    progressAtMilestone,
    progressWithExactLevel,
    stepTalent,
    type TalentSlot,
  } from "#lib/roster/roster-progress-edit.js";
  import {
    MAX_TALENT,
    levelCapForAscension,
  } from "#lib/planner/upgrade-costs.js";
  import {
    getCharacterKitIconsCached,
    loadCharacterKitIcons,
  } from "#lib/app/character-kit-icons.js";
  import type { InvestmentBuildKitIcons } from "#lib/investment/investment-build-card.js";

  let {
    nameId,
    progress = null,
    onChange,
  }: {
    /** For constellation / talent icons. */
    nameId: string;
    progress?: RosterProgress | null;
    onChange: (next: RosterProgress) => void;
  } = $props();

  let draft = $derived(
    cloneRosterProgress(progress) ?? {
      ...DEFAULT_ROSTER_PROGRESS,
      talents: { ...DEFAULT_ROSTER_PROGRESS.talents },
    },
  );

  let kit = $state<InvestmentBuildKitIcons | null>(null);
  $effect(() => {
    const id = nameId;
    let cancelled = false;
    kit = getCharacterKitIconsCached(id);
    void loadCharacterKitIcons(id)
      .then((icons) => {
        if (!cancelled) kit = icons;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  });

  let position = $derived(levelMilestonePosition(draft));
  let cap = $derived(levelCapForAscension(draft.ascension));

  const CONSTELLATIONS = Array.from(
    { length: MAX_CONSTELLATION },
    (_, i) => i + 1,
  );
  const TALENTS: { slot: TalentSlot; label: string; title: string }[] = [
    { slot: "normal", label: "NA", title: "Normal attack" },
    { slot: "skill", label: "E", title: "Elemental skill" },
    { slot: "burst", label: "Q", title: "Elemental burst" },
  ];

  function talentIcon(slot: TalentSlot): string | null {
    if (!kit) return null;
    return slot === "normal" ? kit.talents.auto : kit.talents[slot];
  }

  function commit(next: RosterProgress | null) {
    if (next) onChange(next);
  }

  function commitLevel(input: HTMLInputElement) {
    const next = progressWithExactLevel(draft, input.value);
    if (next) onChange(next);
    else input.value = String(draft.level);
  }
</script>

<div class="quick">
  <section class="quick-group" aria-labelledby="quick-level">
    <div class="quick-head">
      <h3 id="quick-level" class="quick-title">Level</h3>
      <span class="quick-value">
        <b>{draft.level}</b> / {cap}
      </span>
    </div>
    <div class="level-row">
      <div class="level-chips">
        {#each LEVEL_MILESTONES as milestone, i (milestone.label)}
          {@const current = position.exact && i === position.reached}
          <button
            type="button"
            class="chip"
            class:current
            class:reached={!current && i <= position.reached}
            aria-pressed={current}
            title="Lv {milestone.level} · Ascension {milestone.ascension}"
            onclick={() => commit(progressAtMilestone(draft, milestone))}
            >{milestone.label}</button
          >
        {/each}
      </div>
      <label class="level-exact">
        <span>Lv</span>
        <input
          type="text"
          inputmode="numeric"
          aria-label="Exact level"
          value={draft.level}
          onchange={(e) => commitLevel(e.currentTarget)}
          onkeydown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      </label>
    </div>
  </section>

  <section class="quick-group" aria-labelledby="quick-cons">
    <div class="quick-head">
      <h3 id="quick-cons" class="quick-title">Constellation</h3>
      <span class="quick-value"><b>C{draft.constellation}</b></span>
    </div>
    <div class="cons-row">
      {#each CONSTELLATIONS as index (index)}
        {@const info = kit?.constellations.find((c) => c.index === index)}
        {@const lit = index <= draft.constellation}
        <button
          type="button"
          class="con"
          class:lit
          aria-pressed={lit}
          aria-label="C{index}{info ? `: ${info.name}` : ''}"
          title={info?.name}
          onclick={() => onChange(activateConstellation(draft, index))}
        >
          {#if info?.icon}
            <img src={info.icon} alt="" />
          {/if}
          <span class="con-label">C{index}</span>
        </button>
      {/each}
    </div>
  </section>

  <section class="quick-group" aria-labelledby="quick-talents">
    <h3 id="quick-talents" class="quick-title">Talents</h3>
    <div class="talents">
      {#each TALENTS as talent (talent.slot)}
        {@const value = draft.talents[talent.slot]}
        {@const icon = talentIcon(talent.slot)}
        <div class="talent" title={talent.title}>
          {#if icon}
            <img class="talent-icon" src={icon} alt="" />
          {/if}
          <span class="talent-label">{talent.label}</span>
          <span class="stepper">
            <button
              type="button"
              class="step"
              aria-label="Lower {talent.title}"
              disabled={value <= 1}
              onclick={() => commit(stepTalent(draft, talent.slot, -1))}
              >−</button
            >
            <span class="talent-value" aria-live="polite">{value}</span>
            <button
              type="button"
              class="step"
              aria-label="Raise {talent.title}"
              disabled={value >= MAX_TALENT}
              onclick={() => commit(stepTalent(draft, talent.slot, 1))}
              >+</button
            >
          </span>
        </div>
      {/each}
    </div>
  </section>
</div>

<style>
  .quick {
    --quick-accent-color: var(--quick-accent, var(--foreground-mid));
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }

  .quick-group {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .quick-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .quick-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--foreground-color);
  }

  .quick-value {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .quick-value b {
    color: var(--foreground-color);
    font-size: var(--text-base);
  }

  button {
    font: inherit;
    color: var(--foreground-color);
    background: var(--control-fill);
    border: 1px solid transparent;
    cursor: pointer;
    transition: var(--control-transition);
  }

  button:hover:not(:disabled) {
    background: var(--control-fill-hover);
  }

  button:focus-visible,
  .level-exact:focus-within {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  /* ── Level ── */
  .level-row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .level-chips {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 4px;
  }

  @container (min-width: 40rem) {
    .level-chips {
      grid-template-columns: repeat(14, minmax(0, 1fr));
    }
  }

  .chip {
    height: 2.1rem;
    padding: 0;
    border-radius: var(--radius-sm, 7px);
    font-size: var(--text-xs);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .chip.reached {
    background: color-mix(in srgb, var(--quick-accent-color) 16%, transparent);
  }

  .chip.current,
  .chip.current:hover {
    background: var(--display-color);
    color: var(--display-ink);
  }

  .level-exact {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    height: 2.1rem;
    padding: 0 0.6rem;
    border-radius: var(--radius-sm, 7px);
    background: var(--control-fill);
    color: var(--foreground-mid);
    font-size: var(--text-sm);
  }

  .level-exact input {
    width: 2.2ch;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--foreground-color);
    font: inherit;
    font-weight: 700;
    text-align: right;
    outline: none;
  }

  /* Beside the exact level, "20+" doesn't fit its button on a small phone. */
  @container (max-width: 15.5rem) {
    .level-row {
      flex-direction: column;
      align-items: stretch;
    }

    .level-exact {
      align-self: flex-end;
    }
  }

  /* ── Constellations ── */
  .cons-row {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    max-width: 26rem;
    padding-bottom: 0.6rem;
  }

  .con {
    position: relative;
    display: grid;
    place-items: center;
    width: 3rem;
    height: 3rem;
    padding: 0;
    border-radius: 999px;
    opacity: 0.45;
  }

  .con.lit {
    opacity: 1;
    border-color: var(--quick-accent-color);
    background: radial-gradient(
      circle,
      color-mix(in srgb, var(--quick-accent-color) 40%, transparent),
      var(--control-fill) 70%
    );
  }

  .con:hover {
    opacity: 1;
  }

  .con img {
    width: 2rem;
    height: 2rem;
  }

  .con-label {
    position: absolute;
    bottom: -0.55rem;
    padding: 0 0.3rem;
    border-radius: 999px;
    background: var(--background-mid);
    font-size: 0.65rem;
    font-weight: 700;
    color: var(--foreground-mid);
  }

  .con.lit .con-label {
    color: var(--foreground-color);
  }

  /* ── Talents ── */
  .talents {
    display: grid;
    gap: var(--space-2);
  }

  /* Three across only when each card fits icon, label and stepper. */
  @container (min-width: 40rem) {
    .talents {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .talent {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0.5rem 0.65rem;
    border: 0.5px solid
      color-mix(in srgb, var(--foreground-color) 14%, transparent);
    border-radius: 9px;
  }

  .talent-icon {
    width: 2rem;
    height: 2rem;
  }

  .talent-label {
    flex: 1;
    font-weight: 700;
  }

  .stepper {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .step {
    width: 1.8rem;
    height: 1.8rem;
    padding: 0;
    border-radius: 999px;
    font-weight: 700;
  }

  .step:disabled {
    background: transparent;
    color: color-mix(in srgb, var(--foreground-color) 35%, transparent);
    cursor: default;
  }

  .talent-value {
    min-width: 1.4rem;
    text-align: center;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
</style>
