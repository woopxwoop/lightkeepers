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
  import { gearGoals } from "#lib/roster/gear-goals.js";
  import type { AuditRow } from "#lib/roster/audit-grades.js";
  import {
    auditStepCrown,
    auditStepMeter,
    auditStepOrder,
    isTalentStep,
  } from "#lib/roster/audit-view.js";
  import type { AuditPlannerState } from "#lib/planner/audit-planner-goals.js";
  import { useWeapon } from "#lib/equipment/equipment-data.svelte.js";
  import type { InvestmentBuildKitIcons } from "#lib/investment/investment-build-card.js";
  import AuditArtifactDetail from "#lib/ui/components/AuditArtifactDetail.svelte";
  import AuditHero from "./AuditHero.svelte";
  import AuditGearTiles from "./AuditGearTiles.svelte";
  import AuditMeter from "./AuditMeter.svelte";
  import CrownGain from "#lib/ui/components/CrownGain.svelte";
  import Button from "#lib/ui/components/Button.svelte";
  import { getUiAssetUrl } from "#lib/utils.js";

  let {
    row,
    rank = null,
    usage = null,
    href,
    plannerState,
    busy = false,
    onAdd,
    onIgnore,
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
    onIgnore: () => void;
    /** False in the phone sheet, whose head already shows the name. */
    titled?: boolean;
  } = $props();

  const weapon = useWeapon(() => row.weaponKey ?? "");

  let name = $derived(row.character.name ?? row.nameId);
  /** Every goal, met ones too; the bar alone says which are done. */
  let meters = $derived(
    auditStepOrder(row.grade.goals, row.builds).map(auditStepMeter),
  );
  let firstTalent = $derived(meters.find(isTalentStep));
  let behind = $derived(meters.filter((meter) => !meter.reached).length);
  let gear = $derived(
    row.builds && row.artifacts ? gearGoals(row.builds, row.artifacts) : [],
  );
  let kicker = $derived(rank != null ? `#${rank} in Build next` : "On track");
  let why = $derived.by(() => {
    if (!usage) return null;
    return `Used in ${usage} of Stygian clears`;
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
  <AuditHero
    character={row.character}
    {href}
    {kicker}
    {why}
    {titled}
    onignore={onIgnore}
  >
    {#snippet action()}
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
    {/snippet}
  </AuditHero>

  <!-- Each part shows only when the roster has data for it. -->
  {#if meters.length > 0}
    <section class="block" aria-labelledby="levels-{row.nameId}">
      <div class="block-head">
        <h3 class="block-title" id="levels-{row.nameId}">
          {row.levelsKnown ? "Levels & talents" : "Weapon"}
        </h3>
        {#if behind > 0}
          <span class="block-note">{behind} below target</span>
        {:else}
          <span class="block-done" role="img" aria-label="All goals met">✓</span
          >
        {/if}
      </div>
      <ul class="meters">
        {#each meters as meter (meter.kind)}
          {@const icon = adviceStepIconSrc(
            meter.kind,
            kit?.talents ?? null,
            getUiAssetUrl,
            weapon.icon,
          )}
          {@const crown = auditStepCrown(meter, row.builds)}
          <AuditMeter
            {icon}
            label={meter.label}
            name={meter.name}
            reached={meter.reached}
            currentPct={meter.currentPct}
            targetPct={meter.targetPct}
            newRow={meter === firstTalent}
          >
            {#snippet mark()}
              {#if crown}<CrownGain {crown} iconOnly />{/if}
            {/snippet}
            {#snippet value()}
              {#if meter.reached}{meter.current}{:else}{meter.current} → {meter.target}{/if}
            {/snippet}
          </AuditMeter>
        {/each}
      </ul>
    </section>
  {/if}

  {#if row.artifacts}
    <section class="block" aria-labelledby="artifacts-{row.nameId}">
      <div class="block-head">
        <h3 class="block-title" id="artifacts-{row.nameId}">Artifacts</h3>
      </div>
      {#if gear.length > 0}
        <ul class="meters"><AuditGearTiles goals={gear} /></ul>
      {/if}
      <AuditArtifactDetail
        audit={row.artifacts}
        gain={row.builds?.artifact_importance?.mean_pct_gain ?? null}
      />
    </section>
  {/if}
</article>

<style>
  .detail {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
    min-width: 0;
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
    color: var(--foreground-mid);
  }

  .block-note {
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

  .block-done {
    color: var(--gain-strong);
    font-size: var(--text-base);
    font-weight: 700;
    line-height: 1;
  }

  @media (max-width: 640px) {
    .meters {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
