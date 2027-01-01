/**
 * Build Audit rows: grade owned characters once, then keep the ones below
 * their Builds targets as the build-next queue.
 */

import {
  compareGradeRows,
  formatAdviceStep,
  gradeOwnedBuild,
  type AccountBuildAdviceStep,
  type AccountBuildGrade,
  type AccountBuildNameResolvers,
} from "#lib/roster/account-build-grade.js";
import type {
  CharacterOwned,
  InventoryArtifact,
  InventoryWeapon,
  RosterProgress,
} from "#lib/definitions.js";
import {
  auditArtifacts,
  type ArtifactAudit,
} from "#lib/roster/artifact-audit.js";
import type { ArtifactGuide } from "#lib/roster/artifact-guides.js";
import { levelsKnownIn } from "#lib/roster/roster-progress.js";
import { rosterBuildViewFromOwned } from "#lib/roster/roster-build-card.js";
import { wornBuildId } from "#lib/roster/worn-build.js";
import { buildGuide, buildSummary } from "#lib/characters/build-summary.js";
import type { CharacterIndex } from "#lib/types/investment.js";
import { toGoodKey } from "#lib/utils.js";

export type AuditRow = {
  character: CharacterOwned;
  nameId: string;
  /** Whose talent icons: the Traveler has a kit per element. */
  kitId: string;
  sortName: string;
  grade: AccountBuildGrade;
  /** False when the roster has no levels for them; the grade skips those. */
  levelsKnown: boolean;
  progress: RosterProgress;
  weaponKey: string | null;
  /** Of the build they wear, for a character with several (ADR-0051). */
  builds: CharacterIndex | null;
  /** Equipped-artifact checks; null without imported artifacts or Builds data, or when the checks are off. */
  artifacts: ArtifactAudit | null;
};

export function gradeAuditRoster(input: {
  roster: readonly CharacterOwned[];
  guides?: ReadonlyMap<string, ArtifactGuide>;
  weapons: readonly InventoryWeapon[];
  artifacts: readonly InventoryArtifact[];
  /** False: they only pick the build, and every row's `artifacts` is null. */
  artifactChecks?: boolean;
  summaryFor: (key: string) => CharacterIndex | null;
  summaryError: boolean;
  resolvers: AccountBuildNameResolvers;
}): AuditRow[] {
  const { artifactChecks = true } = input;
  const hasLevels = levelsKnownIn(input.roster);
  return input.roster
    .filter((c) => c.isOwned)
    .map((character) => {
      const view = rosterBuildViewFromOwned(
        character,
        input.weapons,
        artifactChecks ? input.artifacts : [],
      );
      const summaryKey = view.locationKey || toGoodKey(character.name) || "";
      const summary = summaryKey ? input.summaryFor(summaryKey) : null;
      const build = wornBuildId(summary, character.name_id, input);
      const builds = summary && buildSummary(summary, build);
      const known = hasLevels(character.progress);
      const grade = gradeOwnedBuild({
        view,
        levelsKnown: known,
        builds,
        summaryError: input.summaryError,
        ...input.resolvers,
      });
      return {
        character,
        nameId: character.name_id,
        kitId: view.kitId,
        sortName: character.name ?? character.name_id,
        grade,
        levelsKnown: known,
        progress: view.progress,
        weaponKey: view.weapon?.key ?? null,
        builds,
        artifacts:
          !artifactChecks || grade.bucket === "ungraded"
            ? null
            : auditArtifacts({
                view,
                levelsKnown: known,
                guide: buildGuide(input.guides?.get(summaryKey), build),
                builds,
                getSetName: input.resolvers.getSetName,
                translateStat: input.resolvers.translateStat,
              }),
      };
    });
}

/**
 * Stable regrade key. Character ids alone miss a cloud sync that keeps the
 * same roster and replaces the progress those grades were computed from.
 */
export function auditRosterFingerprint(
  owned: readonly CharacterOwned[],
): string {
  return owned
    .map((character) => {
      const progress = character.progress;
      const talents = progress?.talents;
      const weapon = progress?.weapon;
      return [
        character.name_id,
        progress?.level ?? "",
        progress?.ascension ?? "",
        progress?.constellation ?? "",
        progress?.element ?? "",
        talents?.normal ?? "",
        talents?.skill ?? "",
        talents?.burst ?? "",
        weapon?.key ?? "",
        weapon?.level ?? "",
        weapon?.ascension ?? "",
        weapon?.refinement ?? "",
      ].join("\0");
    })
    .sort()
    .join("\n");
}

/** Below level/talent targets, or artifacts that need attention. */
export function needsBuildWork(
  row: Pick<AuditRow, "grade" | "artifacts">,
): boolean {
  return (
    row.grade.bucket === "needs_work" || row.artifacts?.needsAttention === true
  );
}

/**
 * Characters below their Builds targets or with artifacts worth fixing,
 * highest Stygian usage first, then biggest gaps. On-track and ungraded
 * characters are left out of the queue. Ungraded means the summary was
 * missing or unusable, not that the build is done.
 */
export function buildNextRows(
  rows: readonly AuditRow[],
  usageByNameId: ReadonlyMap<string, number>,
): AuditRow[] {
  return rows
    .filter(needsBuildWork)
    .sort((a, b) => compareGradeRows(a, b, null, usageByNameId));
}

/** Nothing to judge: no levels or artifacts, and no weapon step to take. */
function hasNothingToCheck(row: AuditRow): boolean {
  return (
    row.grade.bucket === "built_well" && !row.levelsKnown && !row.artifacts
  );
}

/** Graded characters with nothing to do, for the "on track" line. */
export function onTrackRows(
  rows: readonly AuditRow[],
  usage?: ReadonlyMap<string, number>,
): AuditRow[] {
  const done = rows.filter(
    (r) =>
      r.grade.bucket === "built_well" &&
      !needsBuildWork(r) &&
      !hasNothingToCheck(r),
  );
  return usage
    ? done.sort(
        (a, b) =>
          (usage.get(b.nameId) ?? 0) - (usage.get(a.nameId) ?? 0) ||
          a.sortName.localeCompare(b.sortName),
      )
    : done;
}

/** Characters the audit leaves out because the roster only says they're owned. */
export function skippedRows(rows: readonly AuditRow[]): AuditRow[] {
  return rows.filter(hasNothingToCheck);
}

function characterCount(count: number): string {
  return `${count} ${count === 1 ? "character" : "characters"}`;
}

function ungradedDataPhrase(rows: readonly Pick<AuditRow, "grade">[]): string {
  let stale = false;
  let missing = false;
  let error = false;
  for (const row of rows) {
    if (row.grade.bucket !== "ungraded") continue;
    if (row.grade.ungradedReason === "stale") stale = true;
    else if (row.grade.ungradedReason === "missing") missing = true;
    else error = true;
  }
  if (stale && !missing && !error) return "Builds data is out of date";
  if (missing && !stale && !error) return "Builds data is missing";
  if (error && !stale && !missing) return "Builds didn’t load";
  return "Builds data is missing or out of date";
}

/** Why ungraded characters are absent from the queue. Null when every row was graded. */
export function auditUngradedNote(
  rows: readonly Pick<AuditRow, "grade">[],
): string | null {
  const ungraded = rows.filter((row) => row.grade.bucket === "ungraded").length;
  if (ungraded === 0) return null;
  return `Couldn’t grade ${characterCount(ungraded)} — ${ungradedDataPhrase(rows)}.`;
}

/**
 * Empty build-next copy. A roster of only ungraded characters is missing
 * data, not a set of finished builds, and skipped characters weren't checked.
 */
export function auditEmptyQueueMessage(rows: readonly AuditRow[]): string {
  // Everyone else is ignored: that isn't "everyone meets their targets".
  if (skippedRows(rows).length === rows.length) return "No one left to check.";
  const note = auditUngradedNote(rows);
  if (!note && skippedRows(rows).length === 0) {
    return "Everyone meets their Builds targets.";
  }
  const built = onTrackRows(rows).length;
  if (note && built === 0) return note;
  const done =
    built === 1
      ? "1 character meets their Builds targets"
      : `${built} characters meet their Builds targets`;
  return note ? `${done}. ${note}` : `${done}.`;
}

/** Weapon steps are prefixed so "Lv 80 → Lv 90" can't read as the character. */
export function auditStepLabel(step: AccountBuildAdviceStep): string {
  const text = formatAdviceStep(step);
  return step.kind === "weapon_level" || step.kind === "weapon_ascension"
    ? `Weapon ${text}`
    : text;
}
