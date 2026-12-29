<script lang="ts">
  /** The open bag item: stats, who wears it, and its set bonus or passive. */
  import CharacterIcon from "#lib/ui/components/CharacterIcon.svelte";
  import GameText from "#lib/ui/components/GameText.svelte";
  import WeaponIcon from "#lib/ui/components/WeaponIcon.svelte";
  import type { CharacterPortraitRef } from "#lib/definitions.js";
  import {
    artifactMainStatText,
    weaponBaseAtk,
    weaponSubstatDisplay,
  } from "#lib/equipment/build-stat-display.js";
  import { resolveWeaponStats } from "#lib/equipment/build-stats.js";
  import {
    artifactPieceIconSrc,
    ensureWeaponRefinements,
    weaponRefinements,
  } from "#lib/equipment/equipment-data.js";
  import {
    useArtifactSet,
    useEquipmentData,
    useWeapon,
  } from "#lib/equipment/equipment-data.svelte.js";
  import { artifactSlotLabel } from "#lib/roster/artifact-audit.js";
  import type { InventoryRow } from "#lib/roster/inventory-view.js";
  import { formatGoodStatValue } from "#lib/roster/roster-build-card.js";
  import { statIconUrl, translateStatKey } from "#lib/utils.js";

  type StatLine = {
    icon: string | null;
    label: string;
    value: string;
    /** Fourth substat that only counts from +4. */
    locked?: boolean;
  };
  type Passive = { title: string; text: string };

  let {
    row,
    owner,
  }: {
    row: InventoryRow;
    owner: CharacterPortraitRef | undefined;
  } = $props();

  const equipment = useEquipmentData({ baseStats: true });
  const weaponLookup = useWeapon(() =>
    row.kind === "weapon" ? row.item.key : "",
  );
  const setLookup = useArtifactSet(() =>
    row.kind === "artifact" ? row.item.setKey : "",
  );

  $effect(() => {
    if (row.kind !== "weapon") return;
    void ensureWeaponRefinements().catch((error) => {
      console.error("[equipment-data] refinements load failed:", error);
    });
  });

  let name = $derived(
    row.kind === "weapon"
      ? (weaponLookup.weapon?.name ?? row.item.key)
      : (setLookup.set?.name ?? row.item.setKey),
  );
  let facts = $derived(
    row.kind === "weapon"
      ? [
          row.group,
          row.stars ? `${row.stars}★` : "",
          `Lv ${row.item.level}`,
          `R${row.item.refinement}`,
        ]
      : [
          artifactSlotLabel(row.item.slotKey),
          `${row.item.rarity}★`,
          `+${row.item.level}`,
        ],
  );
  let pieceIcon = $derived.by(() => {
    void equipment.version;
    return row.kind === "artifact"
      ? artifactPieceIconSrc(row.item.setKey, row.item.slotKey)
      : null;
  });

  /** The large figure: an artifact's main stat, a weapon's base ATK. */
  let headline = $derived.by((): { label: string; value: string } | null => {
    void equipment.version;
    if (row.kind === "artifact") {
      return {
        label: translateStatKey(row.item.mainStatKey),
        value: artifactMainStatText(row.item),
      };
    }
    const atk = weaponBaseAtk(
      resolveWeaponStats(row.item.key, row.item.level, row.item.ascension),
    );
    return atk == null ? null : { label: "Base ATK", value: String(atk) };
  });

  let lines = $derived.by((): StatLine[] => {
    void equipment.version;
    if (row.kind === "artifact") {
      const line =
        (locked: boolean) => (sub: { key: string; value: number }) => ({
          icon: statIconUrl(sub.key),
          label: translateStatKey(sub.key),
          value: formatGoodStatValue(sub.key, sub.value),
          locked,
        });
      return [
        ...row.item.substats.map(line(false)),
        ...(row.item.unactivatedSubstats ?? []).map(line(true)),
      ];
    }
    const sub = weaponSubstatDisplay(
      resolveWeaponStats(row.item.key, row.item.level, row.item.ascension),
      weaponLookup.weapon,
    );
    if (!sub) return [];
    return [
      {
        icon: sub.iconKey ? statIconUrl(sub.iconKey) : null,
        label: sub.label,
        value: sub.text,
      },
    ];
  });

  let passives = $derived.by((): Passive[] => {
    void equipment.version;
    if (row.kind === "artifact") {
      return (setLookup.set?.bonuses ?? []).map((bonus) => ({
        title: bonus.needCount === 1 ? "1 piece" : `${bonus.needCount} pieces`,
        text: bonus.description,
      }));
    }
    const { refinement } = row.item;
    const rank = weaponRefinements(weaponLookup.weapon).find(
      (entry) => entry.rank === refinement,
    );
    return rank
      ? [{ title: `Passive at R${refinement}`, text: rank.description }]
      : [];
  });
</script>

<div class="detail">
  <div class="identity">
    <div class="art">
      {#if row.kind === "weapon"}
        <WeaponIcon weaponKey={row.item.key} alt="" />
      {:else if pieceIcon}
        <img src={pieceIcon} alt="" />
      {/if}
    </div>
    <div class="identity-text">
      <h2 class="name">{name}</h2>
      <p class="facts">{facts.filter(Boolean).join(" · ")}</p>
    </div>
  </div>

  {#if headline}
    <div>
      <div class="headline-label">{headline.label}</div>
      <div class="headline-value">{headline.value}</div>
    </div>
  {/if}

  {#if lines.length > 0}
    <ul class="lines">
      {#each lines as line, i (i)}
        <li class="line">
          {#if line.icon}
            <img class="stat-icon line-icon" src={line.icon} alt="" />
          {/if}
          <span class="line-label">
            {line.label}{#if line.locked}{" "}(from +4){/if}
          </span>
          <span class="line-value">{line.value}</span>
        </li>
      {/each}
    </ul>
  {/if}

  <div class="wearer">
    {#if owner}
      <span class="wearer-icon" aria-hidden="true">
        <CharacterIcon character={owner} iconStyle="enka" />
      </span>
    {/if}
    {row.item.location
      ? `Equipped on ${owner?.name ?? row.item.location}`
      : "Not equipped"}
  </div>

  {#if passives.length > 0}
    <div class="passives">
      {#each passives as passive (passive.title)}
        <div>
          <h3 class="passive-title">{passive.title}</h3>
          <GameText class="passive-text" text={passive.text} />
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .detail {
    display: flex;
    flex-direction: column;
    gap: 1.15rem;
  }

  .identity {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }

  .art {
    flex-shrink: 0;
    width: 6rem;
    height: 6rem;
    border-radius: var(--radius-lg);
    background: var(--control-fill);
  }

  .art :global(img) {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .identity-text {
    min-width: 0;
  }

  .name {
    font-size: 1.2rem;
    line-height: 1.25;
    color: var(--display-color);
    overflow-wrap: anywhere;
  }

  .facts {
    margin-top: 0.3rem;
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .headline-label {
    font-size: var(--text-sm);
    color: var(--foreground-mid);
  }

  .headline-value {
    font-family: var(--font-display);
    font-size: 2rem;
    font-weight: 600;
    line-height: 1.2;
    color: var(--display-color);
    font-variant-numeric: tabular-nums;
  }

  .lines,
  .passives {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin: 0;
    padding: var(--space-4) 0 0;
    border-top: var(--border-width) solid var(--board-border-default);
    list-style: none;
  }

  .line {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    font-size: var(--text-base);
  }

  .line-icon {
    width: 1.05rem;
    height: 1.05rem;
  }

  .line-label {
    flex: 1;
    color: var(--foreground-mid);
  }

  .line-value {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .wearer {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    min-height: 3.75rem;
    padding: 0.6rem 0.8rem;
    border-radius: var(--radius-lg);
    background: var(--control-fill);
    font-size: var(--text-base);
  }

  .wearer-icon {
    flex-shrink: 0;
    width: 2.5rem;
    height: 2.5rem;
    border-radius: 50%;
    overflow: hidden;
    background: var(--surface-selected);
  }

  .passive-title {
    font-size: var(--text-sm);
    font-weight: 700;
  }

  .passives :global(.passive-text) {
    font-size: var(--text-sm);
  }
</style>
