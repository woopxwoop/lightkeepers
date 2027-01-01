/**
 * Every character for the companion app (docs/sync-characters.md), with the
 * player's own levels and gear and the goal that adding one would make.
 *
 * No `$env` imports: the route binds the tables, tests pass fakes.
 */
import { EMOTE_PACK } from "#lib/characters/emote-pack.js";
import { characterHeadshotUrl } from "#lib/characters/emotes.js";
import { isBetaCharacter } from "#lib/characters/is-beta-character.js";
import type {
  Character,
  CharacterOwned,
  InventoryArtifact,
  RosterProgress,
} from "#lib/definitions.js";
import { buildSummary } from "#lib/characters/build-summary.js";
import { wornBuildId } from "#lib/roster/worn-build.js";
import {
  artifactMainStatText,
  sheetStatRows,
  starCount,
  weaponBaseAtk,
  weaponSubstatDisplay,
} from "#lib/equipment/build-stat-display.js";
import {
  computeRosterSheetStats,
  formatSheetStat,
  resolveWeaponStats,
} from "#lib/equipment/build-stats.js";
import {
  artifactPieceIconSrc,
  artifactSetIconSrc,
  artifactSetName,
  weaponByKey,
  weaponIconSrc,
  weaponName,
  weaponStars,
} from "#lib/equipment/equipment-data.js";
import { emptyGoalsState } from "#lib/planner/calculator-goals.js";
import { applyGoalEdit, type GoalEditContext } from "#lib/planner/goal-edit.js";
import { goalRowSummary } from "#lib/planner/goal-row.js";
import { buildsSuggestTarget } from "#lib/planner/planner-targets.js";
import { simKeyForCatalogCharacter } from "#lib/planner/planner-goal-edits.js";
import { levelCapForAscension } from "#lib/planner/upgrade-costs.js";
import {
  formatGoodStatValue,
  INVENTORY_ARTIFACT_SLOTS,
  rosterBuildViewFromOwned,
  type RosterBuildView,
} from "#lib/roster/roster-build-card.js";
import { levelsKnownIn } from "#lib/roster/roster-progress.js";
import {
  isTravelerNameId,
  knownTravelerElements,
} from "#lib/roster/traveler-elements.js";
import {
  readOwned,
  readWornGear,
  suggestedTarget,
  type GoalEditSources,
} from "#lib/server/goal-edit.js";
import type { CharacterIndex } from "#lib/types/investment.js";
import type {
  CharacterUpgradeCosts,
  UpgradeCostsCatalog,
} from "#lib/types/upgrade-costs.js";
import {
  getCharacterCoop,
  getCharacterGachaSplash,
  statIconUrl,
  toGoodKey,
  TRAVELER_GUIDE_ELEMENTS,
  translateStatKey,
  weaponTypeLabel,
} from "#lib/utils.js";

export type SyncCharactersSources = Pick<
  GoalEditSources,
  "roster" | "catalog" | "characters"
> & {
  /** Every Builds summary at once, by sim key. */
  summaries: () => Promise<(simKey: string) => CharacterIndex | null>;
};

const isTraveler = ({ name_id }: Pick<Character, "name_id">) =>
  isTravelerNameId(name_id);

/**
 * What an add would make of `item`, worded as on the planner. Null when it
 * would raise nothing, or when Builds has no say in the target.
 */
export function suggestedGoal(
  item: string,
  summary: CharacterIndex | null,
  context: Omit<GoalEditContext, "suggested">,
): string | null {
  if (!buildsSuggestTarget(summary)) return null;
  const suggested = suggestedTarget(context.catalog, item, summary);
  if (!suggested) return null;
  const added = applyGoalEdit(
    emptyGoalsState(),
    { edit: "add", id: "preview", kind: "character", item },
    { ...context, suggested },
  );
  const goal = added.status === "ok" ? added.state.goals[0] : undefined;
  if (!goal) return null;
  const words = goalRowSummary(goal, context.catalog);
  return words.includes("→") ? words : null;
}

const stat = (key: string, text: string) => ({
  name: translateStatKey(key),
  icon: statIconUrl(key),
  text,
});

function weaponOf({ weapon }: RosterBuildView) {
  if (!weapon) return null;
  const { key, level, ascension, refinement } = weapon;
  const resolved = resolveWeaponStats(key, level, ascension);
  const atk = weaponBaseAtk(resolved);
  const second = weaponSubstatDisplay(resolved, weaponByKey.get(key) ?? null);
  return {
    name: weaponName(key) ?? key,
    icon: weaponIconSrc(key),
    rarity: starCount(weaponStars(key) ?? undefined),
    level,
    maxLevel: levelCapForAscension(ascension),
    refinement,
    stats: [
      ...(atk === null ? [] : [stat("atk", String(atk))]),
      ...(second
        ? [
            {
              name: second.label,
              icon: second.iconKey && statIconUrl(second.iconKey),
              text: second.text,
            },
          ]
        : []),
    ],
  };
}

/** Worn pieces in the game's order; empty slots are left out. */
const artifactsOf = ({ piecesBySlot }: RosterBuildView) =>
  INVENTORY_ARTIFACT_SLOTS.flatMap((slot) => {
    const piece = piecesBySlot[slot];
    if (!piece) return [];
    return {
      slot,
      set: artifactSetName(piece.setKey) ?? piece.setKey,
      icon: artifactPieceIconSrc(piece.setKey, slot),
      rarity: starCount(piece.rarity),
      level: piece.level,
      main: stat(piece.mainStatKey, artifactMainStatText(piece)),
      substats: piece.substats.map(({ key, value }) =>
        stat(key, formatGoodStatValue(key, value)),
      ),
    };
  });

/** The totals on the site's build card, or none for an unknown character. */
function statsOf(view: RosterBuildView) {
  const { progress, weapon, piecesBySlot } = view;
  const sheet = computeRosterSheetStats({
    // Every element of the Traveler has the same base stats.
    characterKey: isTraveler(view.character)
      ? "Traveler"
      : view.locationKey || toGoodKey(view.character.name) || "",
    level: progress.level,
    ascension: progress.ascension,
    weaponKey: weapon?.key ?? null,
    weaponLevel: weapon?.level,
    weaponAscension: weapon?.ascension,
    pieces: INVENTORY_ARTIFACT_SLOTS.map((slot) => piecesBySlot[slot]),
  });
  if (!sheet) return [];
  return sheetStatRows(sheet).flatMap(({ key, label, icon, value }) =>
    value === null
      ? []
      : {
          name: label,
          icon: statIconUrl(icon),
          text: formatSheetStat(key, value),
        },
  );
}

/** What is saved for each of the Traveler's elements, the selected one first. */
function elementsOf(progress: RosterProgress) {
  const known = knownTravelerElements(progress);
  return TRAVELER_GUIDE_ELEMENTS.flatMap((element) => {
    const saved = known[element];
    if (!saved) return [];
    const { constellation, talents } = saved;
    return {
      element,
      selected: element === progress.element,
      constellation,
      talents,
    };
  }).sort((a, b) => Number(b.selected) - Number(a.selected));
}

/**
 * Null when no levels are saved. The Traveler's constellation and talents
 * depend on the element, so they are listed per element instead.
 */
function progressOf(
  character: CharacterOwned,
  known: boolean,
  weapons: GoalEditContext["weapons"],
  artifacts: readonly InventoryArtifact[],
) {
  if (!known) return null;
  const view = rosterBuildViewFromOwned(character, weapons, artifacts);
  const { level, ascension, constellation, talents } = view.progress;
  const traveler = isTraveler(character);
  return {
    level,
    ascension,
    constellation: traveler ? null : constellation,
    talents: traveler ? null : talents,
    elements: elementsOf(view.progress),
    weapon: weaponOf(view),
    sets: view.setCounts.map(({ setKey, count }) => ({
      name: artifactSetName(setKey) ?? setKey,
      icon: artifactSetIconSrc(setKey),
      count,
    })),
    stats: statsOf(view),
    artifacts: artifactsOf(view),
  };
}

/** The planner's entries for a character: one per element for the Traveler. */
const planned = (catalog: UpgradeCostsCatalog, character: Character) =>
  catalog.characters.filter(({ name_id }) =>
    isTraveler(character)
      ? name_id.startsWith("PlayerBoy-")
      : name_id === character.name_id,
  );

export async function syncCharacters(
  sources: SyncCharactersSources,
  userId: string,
) {
  const [catalog, inventory, worn, summaryOf] = await Promise.all([
    sources.catalog(),
    readOwned(sources, userId),
    // Also loads the base stats: without them the totals would be a level 90's.
    readWornGear(sources.roster, userId),
    // As for an add: goals still work without Builds, only not suggested.
    sources.summaries().catch((err: unknown) => {
      console.error("sync characters, builds:", err);
      return () => null;
    }),
  ]);
  const error = inventory.error ?? worn.error;
  if (error) return { data: null, error };

  const { owned, weapons, saved } = inventory;
  const { artifacts } = worn.gear;
  const context = { catalog, owned, weapons };
  const savedOwned = new Set(
    saved.filter((entry) => entry.isOwned).map((entry) => entry.name_id),
  );
  const known = levelsKnownIn(saved);
  const gear = { roster: owned, weapons, ...worn.gear };
  /** What a goal can be added for, and the build worn of a character with several. */
  const goalFor = (
    { name_id: item, element }: CharacterUpgradeCosts,
    has: boolean,
  ) => {
    const summary = summaryOf(simKeyForCatalogCharacter(catalog, item));
    const build = wornBuildId(summary, item, gear);
    return {
      item,
      element,
      suggested: suggestedGoal(
        item,
        summary && buildSummary(summary, build),
        context,
      ),
      // An add counts anyone the save leaves out as owned; the list doesn't.
      ...(has && build ? { build } : {}),
    };
  };

  return {
    data: {
      hasRoster: saved.length > 0,
      characters: owned.map((character) => {
        const { name_id: id, name, element, weapon_type, rarity } = character;
        const has = savedOwned.has(id);
        return {
          id,
          name: name ?? id,
          element: isTraveler(character) ? null : element,
          weaponType: weaponTypeLabel(weapon_type ?? ""),
          rarity: rarity ?? 0,
          beta: isBetaCharacter(id, character.released_at),
          icon: characterHeadshotUrl(EMOTE_PACK, id),
          // The game has no wish art of the Traveler.
          splash: isTraveler(character)
            ? getCharacterCoop(id)
            : getCharacterGachaSplash(id),
          art: getCharacterCoop(id),
          owned: has,
          progress: has
            ? progressOf(
                character,
                known(character.progress),
                weapons,
                artifacts,
              )
            : null,
          goals: planned(catalog, character).map((row) => goalFor(row, has)),
        };
      }),
    },
    error: null,
  };
}
