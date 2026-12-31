<script lang="ts">
  /**
   * Artifact set, main stat, ER and CRIT goals as the same tiles the levels
   * use. An unmet main stat shows what to equip instead; an unmet set lists the
   * approved ones on tap, a less recommended one the better sets, and one
   * that needs a teammate says which. Renders list items; the
   * detail panel owns the grid.
   */
  import { useEquipmentData } from "#lib/equipment/equipment-data.svelte.js";
  import {
    artifactSetIconSrc,
    artifactSetName,
  } from "#lib/equipment/equipment-data.js";
  import type { RecommendedSet } from "#lib/characters/character-builds.js";
  import { setTeammate } from "#lib/roster/artifact-guides.js";
  import { shortStatName, type GearGoal } from "#lib/roster/gear-goals.js";
  import { artifactSlotIconUrl, statIconUrl } from "#lib/utils.js";
  import TeammateLabel from "#lib/ui/components/TeammateLabel.svelte";
  import SetPairHalves from "#lib/ui/components/SetPairHalves.svelte";
  import InfoPopover from "#lib/ui/components/InfoPopover.svelte";
  import AuditMeter from "./AuditMeter.svelte";

  let { goals }: { goals: GearGoal[] } = $props();

  const equipment = useEquipmentData();

  function setIcon(key: string): string | null {
    void equipment.version;
    return artifactSetIconSrc(key);
  }

  /** The equipped approved sets, or a plain flower while none is. */
  function setIcons(keys: string[]): string[] {
    const icons = keys.flatMap((key) => setIcon(key) ?? []);
    return icons.length > 0 ? icons : [artifactSlotIconUrl("flower")];
  }

  function setName(key: string): string {
    void equipment.version;
    return artifactSetName(key) ?? key;
  }

  const pct = (current: number, target: number) =>
    target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
</script>

{#snippet stat(key: string)}
  {@const src = statIconUrl(key)}
  <span class="stat">
    {#if src}<img class="stat-icon" {src} alt="" loading="lazy" />{/if}
    {shortStatName(key)}
  </span>
{/snippet}

{#snippet approvedSet(set: RecommendedSet & { kind: "single" })}
  {@const src = setIcon(set.key)}
  {@const needs = setTeammate(set)}
  <span class="set">
    {#if src}<img {src} alt="" />{/if}
    <span>
      {setName(set.key)}
      {#if needs}<span class="needs"
          ><TeammateLabel {needs} icon={false} /></span
        >{/if}
    </span>
    <span class="set-count">{set.count}pc</span>
  </span>
{/snippet}

{#snippet setList(sets: RecommendedSet[])}
  {#each sets as set, i (i)}
    {#if set.fallback && !sets[i - 1]?.fallback}
      <span class="usable">Also usable</span>
    {/if}
    {#if set.kind === "single"}
      {@render approvedSet(set)}
    {:else}
      <SetPairHalves halves={set.halves} />
    {/if}
  {/each}
{/snippet}

{#each goals as goal (goal.label)}
  {#if goal.kind === "set"}
    <AuditMeter
      icon={setIcons(goal.equipped)}
      label={goal.label}
      name="Artifact set"
      reached={goal.reached}
      mild={goal.mild}
    >
      {#snippet value()}
        {#if goal.reached}<span class="sr-only">Approved</span
          >{:else if goal.mild}Usable{:else if goal.reached === false}<span
            aria-hidden="true">✗</span
          ><span class="sr-only">Not approved</span>{/if}
      {/snippet}
      {#snippet detail()}
        {#if !goal.reached}
          <span class="detail">
            <InfoPopover
              label={goal.mild ? "Better sets" : "Approved sets"}
              align="start"
            >
              <span class="sets">
                {@render setList(
                  goal.approved.filter((set) => !goal.mild || !set.fallback),
                )}
              </span>
            </InfoPopover>
          </span>
        {/if}
        {#if goal.needs}
          <span class="detail"><TeammateLabel needs={goal.needs} /></span>
        {/if}
      {/snippet}
    </AuditMeter>
  {:else if goal.kind === "main"}
    <AuditMeter
      icon={artifactSlotIconUrl(goal.slot)}
      label={goal.label}
      name="{goal.label} main stat"
      reached={goal.reached}
      mild={goal.mild}
    >
      {#snippet value()}
        {#if goal.reached === false}{goal.current
            ? shortStatName(goal.current)
            : "Empty"}{/if}
      {/snippet}
      {#snippet detail()}
        <span class="detail">
          {#if goal.reached && goal.current}
            {@render stat(goal.current)}
          {:else}
            <span class="sr-only">Wanted:</span>
            {#each goal.wanted as key, i (key)}
              {#if i > 0}<span class="or">or</span>{/if}
              {@render stat(key)}
            {/each}
          {/if}
        </span>
      {/snippet}
    </AuditMeter>
  {:else}
    <AuditMeter
      icon={statIconUrl(goal.statKey)}
      iconClass="stat-icon"
      label={goal.label}
      name={goal.total
        ? `Total ${shortStatName(goal.statKey)}`
        : `${shortStatName(goal.statKey)} from artifacts`}
      reached={goal.reached}
      mild={goal.mild}
      currentPct={pct(goal.current, goal.target)}
    >
      {#snippet value()}
        {#if goal.reached}{goal.current}%{:else}{goal.current} → {goal.target}%{/if}
      {/snippet}
    </AuditMeter>
  {/if}
{/each}

<style>
  .detail {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.15rem 0.35rem;
    font-size: var(--text-xs);
    font-weight: 600;
    line-height: 1.35;
    color: var(--foreground-mid);
  }

  .stat {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    white-space: nowrap;
    color: var(--foreground-color);
  }

  .stat img {
    width: 1rem;
    height: 1rem;
    object-fit: contain;
  }

  .sets {
    display: grid;
    gap: 0.35rem;
  }

  .set {
    display: grid;
    grid-template-columns: 1.5rem 1fr auto;
    align-items: center;
    gap: 0.45rem;
  }

  .set img {
    width: 1.5rem;
    height: 1.5rem;
    object-fit: contain;
  }

  .usable {
    font-weight: 700;
  }

  .needs {
    display: block;
    opacity: 0.7;
  }

  .set-count {
    grid-column: 3;
  }

  .or {
    font-weight: 400;
  }
</style>
