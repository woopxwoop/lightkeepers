<script lang="ts">
  /**
   * Expanded Build Audit row: the artifact grade and the five equipped pieces,
   * relevant rolls highlighted and weak pieces outlined.
   */
  import { useEquipmentData } from "#lib/equipment/equipment-data.svelte.js";
  import { artifactPieceIconSrc } from "#lib/equipment/equipment-data.js";
  import {
    AVG_ROLL,
    FLAT_STAT_KEYS,
    artifactCheckLines,
    artifactSlotLabel,
    type ArtifactAudit,
  } from "#lib/roster/artifact-audit.js";
  import { translateStatKey } from "#lib/utils.js";
  import InfoPopover from "#lib/ui/components/InfoPopover.svelte";

  let { audit, gain = null }: { audit: ArtifactAudit; gain?: number | null } = $props();

  const equipment = useEquipmentData();

  const GRADE_LABEL = { poor: "Poor", fair: "Fair", good: "Good", great: "Great" };

  let rolls = $derived(audit.rolls);
  let checks = $derived(artifactCheckLines(audit));
  /** Graded but never flagged (artifacts add under a solid amount). */
  let modest = $derived(audit.rolls?.flaggable === false);
  let fill = $derived(
    rolls ? Math.max(3, Math.min(100, (rolls.rolls / rolls.cutoffs.great) * 100)) : 0,
  );

  function icon(setKey: string, slot: ArtifactAudit["pieces"][number]["slot"]) {
    void equipment.version;
    return artifactPieceIconSrc(setKey, slot);
  }

  function shortStat(key: string): string {
    return translateStatKey(key).replace(/ DMG Bonus$/, " DMG");
  }
</script>

<div class="detail">
  <div class="checks">
    <span class="label">
      <!-- Why rolls aren't graded, or never flagged, lives behind the label. -->
      {#if !rolls}
        <InfoPopover label="Checks" align="start">
          Better substats barely change this character's damage{#if gain != null}
            (about +{gain.toFixed(1)}% fully optimised){/if}, so only the set
          and ER are checked.
        </InfoPopover>
      {:else if modest}
        <InfoPopover label="Checks" align="start">
          Artifacts matter only a little for this character, so their rolls are
          graded but never flagged.
        </InfoPopover>
      {:else}
        Checks
      {/if}
    </span>
    {#each checks as c (c.label + c.detail)}
      <span class="check">
        <b class:ok={c.ok} class:bad={!c.ok}>{c.ok ? "✓" : "✗"} {c.label}</b>
        <span>{c.detail}</span>
      </span>
    {/each}
  </div>
  {#if rolls}
    <div class="grade-line">
      <span class="grade grade-{rolls.grade}">{GRADE_LABEL[rolls.grade]}</span>
      <span class="bar" aria-hidden="true"><span class="bar-fill grade-{rolls.grade}" style="width: {fill}%"></span></span>
      <span class="grade-note">
        {rolls.rolls.toFixed(1)} rolls · target {rolls.cutoffs.great} for Great{#if !modest && rolls.worthFixing !== "low"}
          · worth fixing: {rolls.worthFixing}{/if}
      </span>
    </div>
  {/if}

  <ul class="pieces">
    {#each audit.pieces as p (p.slot)}
      <li class="piece" class:weak={p.weak}>
        <div class="piece-head">
          <span class="slot">{artifactSlotLabel(p.slot)}</span>
          {#if rolls && p.piece}<span class="piece-rolls">{p.rolls.toFixed(1)}</span>{/if}
        </div>
        {#if p.piece}
          {@const src = icon(p.piece.setKey, p.slot)}
          <div class="piece-main">
            {#if src}<img src={src} alt="" loading="lazy" />{/if}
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
                <span>{n !== undefined ? n.toFixed(1) : AVG_ROLL[sub.key] ? "—" : ""}</span>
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
    padding: 0.6rem 0.35rem 0.2rem;
    border-top: var(--border-width) solid
      color-mix(in srgb, var(--foreground-color) 10%, transparent);
  }

  .checks {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.3rem 1rem;
    font-size: var(--text-sm);
  }

  .label {
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--foreground-mid);
  }

  .check {
    display: inline-flex;
    gap: 0.35rem;
    color: var(--foreground-mid);
  }

  .check .ok {
    color: var(--gain-strong);
  }

  .check .bad {
    color: var(--fix-strong);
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

  .grade-poor { background: var(--fix-strong); }
  .grade-fair { background: var(--fix-mild); }
  .grade-good { background: var(--gain-mild); }
  .grade-great { background: var(--gain-strong); }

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

  .piece-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }

  .slot {
    font-size: var(--text-xs);
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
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
