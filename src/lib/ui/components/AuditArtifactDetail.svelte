<script lang="ts">
  /**
   * Build Audit artifact rolls: the grade and the five equipped pieces,
   * relevant rolls highlighted and weak pieces outlined. Set, main stat and ER
   * goals are the gear tiles above it.
   */
  import { useEquipmentData } from "#lib/equipment/equipment-data.svelte.js";
  import { artifactPieceIconSrc } from "#lib/equipment/equipment-data.js";
  import {
    AVG_ROLL,
    FLAT_STAT_KEYS,
    artifactSlotLabel,
    type ArtifactAudit,
  } from "#lib/roster/artifact-audit.js";
  import { translateStatKey } from "#lib/utils.js";
  import InfoPopover from "#lib/ui/components/InfoPopover.svelte";

  let { audit, gain = null }: { audit: ArtifactAudit; gain?: number | null } =
    $props();

  const equipment = useEquipmentData();

  const GRADE_LABEL = {
    poor: "Poor",
    fair: "Fair",
    good: "Good",
    great: "Great",
  };

  let rolls = $derived(audit.rolls);
  /** Graded but never flagged (artifacts add under a solid amount). */
  let modest = $derived(audit.rolls?.flaggable === false);
  let fill = $derived(
    rolls
      ? Math.max(3, Math.min(100, (rolls.rolls / rolls.cutoffs.great) * 100))
      : 0,
  );

  function icon(setKey: string, slot: ArtifactAudit["pieces"][number]["slot"]) {
    void equipment.version;
    return artifactPieceIconSrc(setKey, slot);
  }

  function shortStat(key: string): string {
    return translateStatKey(key).replace(/ DMG Bonus$/, " DMG");
  }
</script>

<div class="detail" class:modest>
  <!-- Why rolls aren't graded, or never flagged. -->
  {#if !rolls}
    <span class="label">
      <InfoPopover label="Rolls not graded" align="start">
        Substats barely matter here{#if gain != null}
          (+{gain.toFixed(1)}% at best){/if}.
      </InfoPopover>
    </span>
  {:else if modest}
    <span class="label">
      <InfoPopover label="Rolls never flagged" align="start">
        {audit.guideOnly
          ? `We have no sims for this ${audit.buildId ? "build" : "character"} yet.`
          : "Artifacts matter little here."}
      </InfoPopover>
    </span>
  {/if}
  {#if rolls}
    <div class="grade-line">
      <span class="grade grade-{rolls.grade}">{GRADE_LABEL[rolls.grade]}</span>
      <span class="bar" aria-hidden="true"
        ><span class="bar-fill grade-{rolls.grade}" style="width: {fill}%"
        ></span></span
      >
      <span class="grade-note">
        {rolls.rolls.toFixed(1)} rolls · target {rolls.cutoffs.great} for Great{#if !modest && rolls.worthFixing !== "low"}{" "}·
          worth fixing: {rolls.worthFixing}{/if}
      </span>
    </div>
  {/if}

  <ul class="pieces">
    {#each audit.pieces as p (p.slot)}
      <li class="piece" class:weak={p.weak}>
        <div class="piece-head">
          <span class="slot">{artifactSlotLabel(p.slot)}</span>
          {#if rolls && p.piece}<span class="piece-rolls"
              >{p.rolls.toFixed(1)}</span
            >{/if}
        </div>
        {#if p.piece}
          {@const src = icon(p.piece.setKey, p.slot)}
          <div class="piece-main">
            {#if src}<img {src} alt="" loading="lazy" />{/if}
            <span>{shortStat(p.piece.mainStatKey)}</span>
          </div>
          <ul class="subs">
            {#each p.piece.substats as sub (sub.key)}
              {@const n = p.rollsByKey[sub.key]}
              <li
                class:relevant={n !== undefined}
                class:derived={n !== undefined && FLAT_STAT_KEYS.has(sub.key)}
              >
                <span>{shortStat(sub.key)}</span>
                <span
                  >{n !== undefined
                    ? n.toFixed(1)
                    : AVG_ROLL[sub.key]
                      ? "—"
                      : ""}</span
                >
              </li>
            {/each}
          </ul>
        {:else}
          <p class="empty">Not equipped</p>
        {/if}
      </li>
    {/each}
  </ul>
</div>

<style>
  .detail {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .label {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--foreground-mid);
  }

  .grade-line {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .grade {
    padding: 0.1rem 0.6rem;
    border-radius: 999px;
    font-size: var(--text-sm);
    font-weight: 700;
    color: var(--background-color);
  }

  .bar {
    position: relative;
    flex: 0 1 12rem;
    height: 6px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--foreground-color) 8%, transparent);
  }

  .bar-fill {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 3px;
  }

  .grade-poor {
    background: var(--fix-strong);
  }
  .grade-fair {
    background: var(--fix-mild);
  }
  .grade-good {
    background: var(--gain-mild);
  }
  .grade-great {
    background: var(--gain-strong);
  }

  /* Never flagged, so nothing here looks like a failure. */
  .modest .grade-poor {
    background: var(--fix-mild);
  }

  .grade-note {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .pieces {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 0.4rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .piece {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    padding: 0.5rem;
    border-radius: var(--radius-md);
    background: color-mix(in srgb, var(--foreground-color) 4%, transparent);
  }

  .piece.weak {
    background: color-mix(in srgb, var(--fix-strong) 8%, transparent);
    box-shadow: inset 0 0 0 1.5px var(--fix-strong);
  }

  .modest .piece.weak {
    background: color-mix(in srgb, var(--foreground-color) 4%, transparent);
    box-shadow: none;
  }

  .piece-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }

  .slot {
    font-size: var(--text-xs);
    font-weight: 700;
    color: var(--foreground-mid);
  }

  .piece-rolls {
    font-size: var(--text-sm);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .piece-main {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    font-size: var(--text-sm);
    font-weight: 600;
  }

  .piece-main img {
    width: 1.5rem;
    height: 1.5rem;
    object-fit: contain;
  }

  .subs {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .subs li {
    display: flex;
    justify-content: space-between;
    gap: 0.3rem;
    font-size: var(--text-sm);
    font-variant-numeric: tabular-nums;
    color: var(--gain-flat);
  }

  .subs li.relevant {
    font-weight: 700;
    color: var(--foreground-color);
  }

  /* Counted, but only because the % version is useful (flat HP / ATK / DEF). */
  .subs li.derived {
    font-weight: 600;
    color: color-mix(in srgb, var(--foreground-color) 55%, var(--gain-flat));
  }

  .empty {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--gain-flat);
  }

  @media (max-width: 640px) {
    .pieces {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
