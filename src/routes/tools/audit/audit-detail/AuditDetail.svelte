<script lang="ts">
  /**
   * Build Audit detail for one character: why it ranks where it does, each
   * level/talent/weapon gap as a meter, and the artifact grade with all five
   * pieces. The desktop panel and the phone sheet both render this.
   */
  import { adviceStepIconSrc } from "#lib/roster/account-build-grade.js";
  import {
    getCharacterKitIconsCached,
    loadCharacterKitIcons,
  } from "#lib/app/character-kit-icons.js";
  import type { AuditRow } from "#lib/roster/audit-grades.js";
  import { auditStepCrown, auditStepMeter } from "#lib/roster/audit-view.js";
  import type { AuditPlannerState } from "#lib/planner/audit-planner-goals.js";
  import { elementBg } from "#lib/characters/element-colors.js";
  import { useWeapon } from "#lib/equipment/equipment-data.svelte.js";
  import type { InvestmentBuildKitIcons } from "#lib/investment/investment-build-card.js";
  import { importPath } from "#lib/ui/nav-links.js";
  import AuditArtifactDetail from "#lib/ui/components/AuditArtifactDetail.svelte";
  import CrownGain from "#lib/ui/components/CrownGain.svelte";
  import Button from "#lib/ui/components/Button.svelte";
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import { getUiAssetUrl } from "#lib/utils.js";

  let {
    row,
    rank = null,
    usage = null,
    href,
    plannerState,
    busy = false,
    onAdd,
    titled = true,
  }: {
    row: AuditRow;
    /** Place in Build next; null for an on-track character. */
    rank?: number | null;
    /** Stygian usage, already formatted ("62%"). */
    usage?: string | null;
    href: string;
    plannerState: AuditPlannerState;
    busy?: boolean;
    onAdd: () => void;
    /** False in the phone sheet, whose head already shows the name. */
    titled?: boolean;
  } = $props();

  const weapon = useWeapon(() => row.weaponKey ?? "");

  let name = $derived(row.character.name ?? row.nameId);
  /** Every goal, met ones too; the bar alone says which are done. */
  let meters = $derived(row.grade.goals.map(auditStepMeter));
  let behind = $derived(meters.filter((meter) => !meter.reached).length);
  let kicker = $derived(rank != null ? `#${rank} in Build next` : "On track");
  let why = $derived.by(() => {
    if (!usage) return null;
    return rank != null
      ? `Used in ${usage} of Stygian clears — that’s why it ranks here.`
      : `Used in ${usage} of Stygian clears.`;
  });

  /** Talent icons come from the kit; only the shown character's is fetched. */
  let kit = $state<InvestmentBuildKitIcons | null>(null);
  $effect(() => {
    const id = row.nameId;
    const cached = getCharacterKitIconsCached(id);
    kit = cached;
    if (cached) return;
    let cancelled = false;
    void loadCharacterKitIcons(id)
      .then((icons) => {
        if (!cancelled) kit = icons;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  });
</script>

<article class="detail" aria-label={titled ? undefined : name}>
  <header class="hero">
    <a
      class="hero-portrait"
      {href}
      tabindex="-1"
      aria-hidden="true"
      style="background: {elementBg(row.character.element)};"
    >
      <CharacterIcon
        character={row.character}
        iconStyle="enka"
        loading="lazy"
      />
    </a>
    <div class="hero-text">
      <span class="hero-kicker">{kicker}</span>
      {#if titled}
        <h2 class="hero-name">{name}</h2>
      {/if}
      {#if why}
        <p class="hero-why">{why}</p>
      {/if}
    </div>
    <div class="hero-actions">
      <a class="text-link" {href}>Open Builds</a>
      {#if plannerState === "add"}
        <Button
          variant="secondary"
          disabled={busy}
          aria-label="Add {name} to Planner"
          onclick={onAdd}>Add to Planner</Button
        >
      {:else if plannerState === "in_planner"}
        <span class="plan-state">In Planner</span>
      {:else if plannerState === "full"}
        <span class="plan-state">Planner full</span>
      {/if}
    </div>
  </header>

  <section class="block" aria-labelledby="levels-{row.nameId}">
    <div class="block-head">
      <h3 class="block-title" id="levels-{row.nameId}">Levels &amp; talents</h3>
      {#if behind > 0}
        <span class="block-note">{behind} below target</span>
      {:else if meters.length > 0}
        <span class="block-done" role="img" aria-label="All goals met">✓</span>
      {/if}
    </div>
    {#if meters.length > 0}
      <ul class="meters">
        {#each meters as meter (meter.kind)}
          {@const icon = adviceStepIconSrc(
            meter.kind,
            kit?.talents ?? null,
            getUiAssetUrl,
            weapon.icon,
          )}
          {@const crown = auditStepCrown(meter, row.builds)}
          <li class="meter" class:reached={meter.reached}>
            <span class="meter-head">
              <span class="meter-label">
                {#if icon}<img
                    class="meter-icon"
                    src={icon}
                    alt=""
                    loading="lazy"
                  />{/if}
                <span aria-hidden="true">{meter.label}</span>
                <span class="sr-only">{meter.name}</span>
                {#if crown}<CrownGain {crown} iconOnly />{/if}
              </span>
              <span class="meter-value">
                {#if meter.reached}<span aria-hidden="true">✓</span>
                  {meter.current}<span class="sr-only">, goal met</span
                  >{:else}{meter.current} → {meter.target}{/if}
              </span>
            </span>
            <span class="meter-bar" aria-hidden="true">
              <!-- A met goal reads as done: full bar, whatever the scale. -->
              <span
                class="meter-fill"
                style="width: {meter.reached ? 100 : meter.currentPct}%"
              ></span>
              {#if !meter.reached}
                <span
                  class="meter-gap"
                  style="left: {meter.currentPct}%; width: {meter.targetPct -
                    meter.currentPct}%"
                ></span>
              {/if}
            </span>
          </li>
        {/each}
      </ul>
    {:else if row.grade.bucket === "needs_work"}
      <ul class="advice">
        {#each row.grade.advice as line (line)}<li>{line}</li>{/each}
      </ul>
    {/if}
    {#if row.grade.aside.length > 0}
      <ul class="advice aside">
        {#each row.grade.aside as line (line)}<li>{line}</li>{/each}
      </ul>
    {/if}
  </section>

  <section class="block" aria-labelledby="artifacts-{row.nameId}">
    <div class="block-head">
      <h3 class="block-title" id="artifacts-{row.nameId}">Artifacts</h3>
    </div>
    {#if row.artifacts}
      <AuditArtifactDetail
        audit={row.artifacts}
        gain={row.builds?.artifact_importance?.mean_pct_gain ?? null}
      />
    {:else}
      <p class="block-empty">
        No equipped artifacts to grade. <a class="text-link" href={importPath}
          >Import them in Settings</a
        >.
      </p>
    {/if}
  </section>
</article>

<style>
  .detail {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    min-width: 0;
  }

  .hero {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3) var(--space-4);
  }

  .hero-portrait {
    flex-shrink: 0;
    display: block;
    width: 72px;
    height: 72px;
    overflow: hidden;
    border-radius: var(--radius-lg);
  }

  .hero-text {
    flex: 1 1 14rem;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .hero-kicker {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--foreground-mid);
  }

  .hero-name {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.5rem;
    font-weight: 600;
    line-height: 1.15;
  }

  .hero-why {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .hero-actions {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--text-sm);
  }

  .plan-state {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
    white-space: nowrap;
  }

  .block {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .block-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .block-title {
    margin: 0;
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--foreground-mid);
  }

  .block-note,
  .block-empty {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .meters {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .meter {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 0.7rem 0.85rem;
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--foreground-color) 4%, transparent);
  }

  .meter-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .meter-label {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
    font-size: var(--text-sm);
    font-weight: 600;
    white-space: nowrap;
  }

  .meter-icon {
    width: 1.25rem;
    height: 1.25rem;
    flex-shrink: 0;
    object-fit: contain;
  }

  .meter-value {
    font-size: var(--text-sm);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--fix-mild);
    white-space: nowrap;
  }

  /* Met: the same green as a passing artifact check. */
  .meter.reached .meter-value,
  .block-done {
    color: var(--gain-strong);
  }

  .meter.reached .meter-fill {
    background: var(--gain-strong);
  }

  .block-done {
    font-size: var(--text-base);
    font-weight: 700;
    line-height: 1;
  }

  .meter-bar {
    position: relative;
    height: 6px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--foreground-color) 8%, transparent);
    overflow: hidden;
  }

  .meter-fill {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: var(--radius-pill);
    background: var(--foreground-color);
  }

  /* The stretch still to go: hatched, so it reads as "not yet" without colour alone. */
  .meter-gap {
    position: absolute;
    top: 0;
    bottom: 0;
    background: repeating-linear-gradient(
      90deg,
      var(--fix-mild) 0 3px,
      transparent 3px 6px
    );
    opacity: 0.7;
  }

  .advice {
    margin: 0;
    padding-left: 1.1rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: var(--text-sm);
  }

  .advice.aside {
    color: var(--foreground-mid);
  }

  @media (max-width: 640px) {
    .hero-portrait {
      width: 56px;
      height: 56px;
    }

    .hero-actions {
      flex: 1 1 100%;
      justify-content: space-between;
    }

    .meters {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    /* Room for "Normal", its crown and "9 → 10" on one line at 360px. */
    .meter {
      padding-inline: 0.5rem;
    }

    .meter-icon {
      width: 1.1rem;
      height: 1.1rem;
    }

    .meter-head,
    .meter-label {
      gap: 0.3rem;
    }
  }
</style>
