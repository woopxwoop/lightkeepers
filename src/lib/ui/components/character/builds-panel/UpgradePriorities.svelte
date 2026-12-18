<script lang="ts">
  /**
   * "What to invest in": talents, level, constellations and signature weapon
   * as separate cards. Each card measures a different step, so each is ranked
   * and scaled on its own (see invest-cards.ts).
   */
  import InvestCard from "#lib/ui/components/character/builds-panel/InvestCard.svelte";
  import { getUiAssetUrl } from "#lib/utils.js";
  import {
    ascensionPrioritySection,
    constellationPrioritySection,
    levelPrioritySection,
    sigWeaponPrioritySection,
    talentPrioritySection,
  } from "#lib/characters/character-builds.js";
  import {
    kitConstellation,
    kitSkillIcon,
  } from "#lib/characters/character-builds-panel.js";
  import { investRows } from "#lib/characters/invest-cards.js";
  import { talentCrown } from "#lib/investment/upgrade-priority.js";
  import type { CharacterKit } from "#lib/types/character-kit.js";
  import type { CharacterIndex } from "#lib/types/investment.js";

  let {
    kit,
    builds,
  }: {
    kit: CharacterKit;
    builds: CharacterIndex;
  } = $props();

  let talentSection = $derived(
    talentPrioritySection(builds, (kitType) => kitSkillIcon(kit, kitType)),
  );
  let levelSection = $derived(levelPrioritySection(builds));
  let ascensionSection = $derived(ascensionPrioritySection(builds));
  let consSection = $derived(constellationPrioritySection(builds));
  let sigSection = $derived(sigWeaponPrioritySection(builds));

  let talentRows = $derived.by(() => {
    if (!talentSection) return [];
    if (talentSection.source === "sim") {
      return investRows(
        talentSection.rows.map((r) => ({
          ...r,
          key: r.slot,
          name: r.label,
          crown: talentCrown(builds, r.slot),
        })),
      );
    }
    return investRows(
      talentSection.rows.map((r, i) => ({
        key: r.slot,
        name: r.label,
        icon: r.icon,
        rank: `${i + 1}`,
      })),
    );
  });

  let levelRows = $derived.by(() => {
    const level = {
      key: "level",
      name: "Level 90",
      icon: getUiAssetUrl("UI_ItemIcon_104003"),
    };
    const asc = {
      key: "asc",
      name: "Ascension 6",
      icon: getUiAssetUrl("UI_ItemIcon_104104"),
    };
    const inputs = [];
    if (levelSection?.source === "sim")
      inputs.push({ ...level, ...levelSection.row });
    else if (levelSection) {
      inputs.push({
        ...level,
        priority: levelSection.priority,
        priorityLabel: levelSection.priorityLabel,
      });
    }
    if (ascensionSection?.source === "sim")
      inputs.push({ ...asc, ...ascensionSection.row });
    return investRows(inputs);
  });

  /** Measured vertical rows (cons / sig) carry their gain fields under `_pct_gain`. */
  function measured(row: object) {
    if (!("mean_pct_gain" in row)) return {};
    const r = row as {
      mean_pct_gain: number;
      median_pct_gain: number;
      min_pct_gain: number;
      max_pct_gain: number;
      teams: number;
    };
    return {
      mean: r.mean_pct_gain,
      median: r.median_pct_gain,
      min: r.min_pct_gain,
      max: r.max_pct_gain,
      teams: r.teams,
    };
  }

  let consRows = $derived(
    investRows(
      (consSection?.rows ?? []).map((row) => {
        const c = kitConstellation(kit, row.cons);
        return {
          key: `c${row.cons}`,
          name: c.name,
          icon: c.icon,
          rank: `C${row.cons}`,
          priority: row.priority,
          priorityLabel: row.priorityLabel,
          ...measured(row),
        };
      }),
    ),
  );

  let sigRows = $derived(
    investRows(
      (sigSection?.rows ?? []).map((row) => ({
        key: row.key,
        name: row.key,
        weaponKey: row.key,
        priority: row.priority,
        priorityLabel: row.priorityLabel,
        ...measured(row),
      })),
    ),
  );
</script>

{#if talentRows.length || levelRows.length || consRows.length || sigRows.length}
  <section class="board-section">
    <h2 class="section-title">What to invest in</h2>
    <div class="invest-grid">
      {#if talentRows.length}
        <InvestCard
          title="Talents"
          kind="talent"
          rows={talentRows}
          simMissing={talentSection?.source === "guide" &&
            talentSection.simMissing}
        />
      {/if}
      {#if levelRows.length}
        <InvestCard
          title="Level"
          kind="level"
          rows={levelRows}
          simMissing={levelSection?.source === "guide" &&
            levelSection.simMissing &&
            !ascensionSection}
        />
      {/if}
      {#if consRows.length}
        <InvestCard
          title="Constellations"
          kind="constellation"
          rows={consRows}
          simMissing={consSection?.source === "guide" && consSection.simMissing}
        />
      {/if}
      {#if sigRows.length}
        <InvestCard
          title="Signature weapon"
          kind="signature"
          rows={sigRows}
          simMissing={sigSection?.source === "guide" && sigSection.simMissing}
        />
      {/if}
    </div>
  </section>
{/if}

<style>
  .invest-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(17rem, 100%), 1fr));
    gap: var(--space-3);
    align-items: start;
  }
</style>
