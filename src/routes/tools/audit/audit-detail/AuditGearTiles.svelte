<script lang="ts">
  /**
   * Artifact set, main stat, ER and CRIT goals as the same tiles the levels
   * use. An unmet tile names what to equip instead. Renders list items; the
   * detail panel owns the grid.
   */
  import { useEquipmentData } from "#lib/equipment/equipment-data.svelte.js";
  import {
    artifactSetIconSrc,
    artifactSetName,
  } from "#lib/equipment/equipment-data.js";
  import { shortStatName, type GearGoal } from "#lib/roster/gear-goals.js";
  import { artifactSlotIconUrl, statIconUrl } from "#lib/utils.js";
  import AuditMeter from "./AuditMeter.svelte";

  let { goals }: { goals: GearGoal[] } = $props();

  const equipment = useEquipmentData();

  function setIcon(key: string): string | null {
    void equipment.version;
    return artifactSetIconSrc(key);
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

{#each goals as goal (goal.label)}
  {#if goal.kind === "set"}
    <AuditMeter
      icon={setIcon(goal.setKey)}
      label={goal.label}
      name="Artifact set"
      reached={goal.reached}
      currentPct={pct(goal.current, goal.target)}
    >
      {#snippet value()}
        {#if goal.reached !== false}{goal.target}pc{:else}{goal.current}
          → {goal.target}{/if}
      {/snippet}
      {#snippet detail()}
        <span class="detail">{setName(goal.setKey)}</span>
      {/snippet}
    </AuditMeter>
  {:else if goal.kind === "main"}
    <AuditMeter
      icon={artifactSlotIconUrl(goal.slot)}
      label={goal.label}
      name="{goal.label} main stat"
      reached={goal.reached}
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
      name="{shortStatName(goal.statKey)} from artifacts"
      reached={goal.reached}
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

  .or {
    font-weight: 400;
  }
</style>
