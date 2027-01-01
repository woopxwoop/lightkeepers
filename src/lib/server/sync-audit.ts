/** Build Audit for the companion. Reads and goal adds use the same grading pass. */
import {
  stygianUsageByNameId,
  type TierListPayload,
} from "#lib/boards/tierlist.js";
import { EMOTE_PACK } from "#lib/characters/emote-pack.js";
import { characterHeadshotUrl } from "#lib/characters/emotes.js";
import type { CharacterOwned } from "#lib/definitions.js";
import { weaponByKey, weaponIconSrc } from "#lib/equipment/equipment-data.js";
import { auditRowPlannerState } from "#lib/planner/audit-planner-goals.js";
import { parseGoalsState } from "#lib/planner/calculator-goals.js";
import { levelCapForAscension } from "#lib/planner/upgrade-costs.js";
import {
  auditEmptyQueueMessage,
  auditUngradedNote,
  buildNextRows,
  gradeAuditRoster,
  onTrackRows,
  skippedRows,
  type AuditRow,
} from "#lib/roster/audit-grades.js";
import {
  auditStepMeter,
  auditStepOrder,
  auditUsageLabel,
  isTalentStep,
  splitIgnored,
} from "#lib/roster/audit-view.js";
import { isTravelerNameId } from "#lib/roster/traveler-elements.js";
import {
  readOwned,
  readWornGear,
  type GoalEditSources,
} from "#lib/server/goal-edit.js";
import type { GoalsTable } from "#lib/server/goals-write.js";
import { MAX_ROSTER_CHARACTERS } from "#lib/server/validation/core.js";
import { parseIgnored, withIgnored } from "#lib/sync/ignored-doc.js";
import type { CharacterIndexFile } from "#lib/types/investment.js";
import { getCharacterCoop, getCharacterGachaSplash } from "#lib/utils.js";

type Sources = Pick<GoalEditSources, "roster" | "characters"> & {
  ignored: GoalsTable;
  index: () => Promise<CharacterIndexFile>;
  tierList: () => Promise<TierListPayload>;
};

export async function readAudit(sources: Sources, userId: string) {
  const [inventory, worn, flags, index, tiers] = await Promise.all([
    readOwned(sources, userId),
    readWornGear(sources.roster, userId),
    sources.ignored.read(userId, "ignored"),
    sources.index(),
    // As on the site, a usage failure loses only the usage ordering.
    sources.tierList().catch(() => null),
  ]);
  const error = inventory.error ?? worn.error ?? flags.error;
  if (error) return { data: null, error };
  const owned = inventory.owned.filter((c) => c.isOwned);
  const { checked, ignored } = splitIgnored(
    owned,
    new Set(parseIgnored(flags.data)),
  );
  const grades = gradeAuditRoster({
    roster: checked,
    weapons: inventory.weapons,
    ...worn.gear,
    artifactChecks: false,
    summaryFor: (key) => index.characters[key] ?? null,
    summaryError: false,
    resolvers: { getWeaponStars: (key) => weaponByKey.get(key)?.stars ?? 0 },
  });
  const usage = stygianUsageByNameId(tiers);
  return {
    data: {
      inventory,
      hasRoster: owned.length > 0,
      ignored,
      grades,
      usage,
      next: buildNextRows(grades, usage),
    },
    error: null,
  };
}

function portrait({ name_id: id, name, element }: CharacterOwned) {
  return {
    id,
    name: name ?? id,
    element,
    icon: characterHeadshotUrl(EMOTE_PACK, id),
    splash: isTravelerNameId(id)
      ? getCharacterCoop(id)
      : getCharacterGachaSplash(id),
  };
}

/** Combine a level and its ascension into one tile, including 80/80 → 80/90. */
function levelMeter(row: AuditRow, weapon: boolean) {
  const current = weapon
    ? row.progress.weapon
    : row.levelsKnown
      ? row.progress
      : null;
  if (!current) return null;
  const step = row.grade.goals.find(
    (s) => s.kind === (weapon ? "weapon_level" : "level"),
  );
  const asc = row.grade.goals.find(
    (s) => s.kind === (weapon ? "weapon_ascension" : "ascension"),
  );
  const cap = levelCapForAscension(current.ascension);
  const targetCap = asc ? levelCapForAscension(asc.target) : cap;
  const target = step?.target ?? current.level;
  const reached = !asc && current.level >= target;
  return {
    current: current.level,
    target,
    cap,
    targetCap,
    reached,
    icon: weapon && row.weaponKey ? weaponIconSrc(row.weaponKey) : null,
  };
}

export async function syncAudit(
  sources: Pick<GoalEditSources, "audit" | "goals" | "catalog">,
  userId: string,
) {
  const [audit, saved, catalog] = await Promise.all([
    sources.audit(userId),
    sources.goals.read(userId, "goals"),
    sources.catalog(),
  ]);
  if (!audit.data || saved.error)
    return { data: null, error: audit.error ?? saved.error };
  const { hasRoster, ignored, grades, usage, next } = audit.data;
  const goals = parseGoalsState({ goals: saved.data });
  const show = (row: AuditRow) => ({
    ...portrait(row.character),
    usage: auditUsageLabel(usage.get(row.nameId)),
    planner: auditRowPlannerState(goals, catalog, row),
    level: levelMeter(row, false),
    weapon: levelMeter(row, true),
    talents: auditStepOrder(row.grade.goals, row.builds)
      .filter(isTalentStep)
      .map(auditStepMeter),
  });
  return {
    data: {
      hasRoster,
      buildNext: next.map(show),
      onTrack: onTrackRows(grades, usage).map(show),
      ignored: ignored.map(portrait),
      skipped: skippedRows(grades).length,
      ungraded: auditUngradedNote(grades),
      emptyMessage: auditEmptyQueueMessage(grades),
    },
    error: null,
  };
}

/** Reapply just this flag if the site or another device saved first. */
export async function saveAuditIgnored(
  table: GoalsTable,
  userId: string,
  edit: { id: string; ignored: boolean },
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await table.read(userId, "ignored");
    if (current.error) return { error: current.error };
    const before = parseIgnored(current.data);
    if (before.includes(edit.id) === edit.ignored) return { error: null };
    const ignored = withIgnored(before, edit.id, edit.ignored);
    if (ignored.length > MAX_ROSTER_CHARACTERS)
      return { error: null, full: true };
    const result = await table.write(userId, { ignored }, current.rev);
    if (result.status === "written") return { error: null };
    if (result.status === "error")
      return { error: result.error ?? new Error("write failed") };
  }
  return { error: new Error("audit change kept losing to other saves") };
}
