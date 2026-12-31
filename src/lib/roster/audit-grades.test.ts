import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AccountBuildGrade } from "./account-build-grade.ts";
import {
  auditEmptyQueueMessage,
  auditRosterFingerprint,
  auditStepLabel,
  auditUngradedNote,
  buildNextRows,
  gradeAuditRoster,
  onTrackRows,
  skippedRows,
  type AuditRow,
} from "./audit-grades.ts";
import type {
  CharacterOwned,
  InventoryArtifact,
  RosterProgress,
} from "../definitions.ts";
import type { CharacterIndex } from "../types/investment.ts";

const progress: RosterProgress = {
  level: 90,
  ascension: 6,
  constellation: 0,
  talents: { normal: 10, skill: 9, burst: 9 },
  weapon: null,
};

function grade(
  bucket: AccountBuildGrade["bucket"],
  priority = 0,
  ungradedReason: AccountBuildGrade["ungradedReason"] = null,
): AccountBuildGrade {
  return {
    bucket,
    complete: true,
    axes: null,
    gaps: [],
    adviceSteps: [],
    goals: [],
    advice: [],
    priority,
    ungradedReason,
  };
}

function row(
  nameId: string,
  bucket: AccountBuildGrade["bucket"],
  opts: {
    priority?: number;
    reason?: AccountBuildGrade["ungradedReason"];
  } = {},
): AuditRow {
  return {
    character: {
      name_id: nameId,
      name: nameId,
      isOwned: true,
    } as CharacterOwned,
    nameId,
    kitId: nameId,
    sortName: nameId,
    grade: grade(bucket, opts.priority, opts.reason),
    levelsKnown: true,
    progress,
    weaponKey: null,
    builds: null,
    artifacts: null,
  };
}

describe("audit-grades", () => {
  it("keeps only characters below their targets", () => {
    const rows = [
      row("A", "needs_work"),
      row("B", "built_well"),
      row("C", "ungraded", { reason: "missing" }),
      row("D", "needs_work"),
    ];
    assert.deepEqual(
      buildNextRows(rows, new Map()).map((r) => r.nameId),
      ["A", "D"],
    );
  });

  it("adds at-target characters whose artifacts need attention", () => {
    const attention = { needsAttention: true } as AuditRow["artifacts"];
    const fine = { needsAttention: false } as AuditRow["artifacts"];
    const rows = [
      { ...row("A", "built_well"), artifacts: attention },
      { ...row("B", "built_well"), artifacts: fine },
      row("C", "built_well"),
    ];
    assert.deepEqual(
      buildNextRows(rows, new Map()).map((r) => r.nameId),
      ["A"],
    );
    assert.deepEqual(
      onTrackRows(rows).map((r) => r.nameId),
      ["B", "C"],
    );
  });

  it("orders build next by usage, then Builds priority, then name", () => {
    const rows = [
      row("Low", "needs_work", { priority: 50 }),
      row("High", "needs_work", { priority: 1 }),
      row("TieB", "needs_work", { priority: 5 }),
      row("TieA", "needs_work", { priority: 9 }),
    ];
    const usage = new Map([
      ["High", 60],
      ["Low", 5],
      ["TieA", 20],
      ["TieB", 20],
    ]);
    assert.deepEqual(
      buildNextRows(rows, usage).map((r) => r.nameId),
      ["High", "TieA", "TieB", "Low"],
    );
  });

  it("regrades when the same characters change progress", () => {
    const yae = {
      name_id: "Yae",
      name: "Yae",
      isOwned: true,
      progress: { ...progress, level: 80 },
    } as CharacterOwned;
    const beidou = {
      name_id: "Beidou",
      name: "Beidou",
      isOwned: true,
      progress: { ...progress, level: 70 },
    } as CharacterOwned;
    const sameIds = auditRosterFingerprint([
      { ...yae, progress: { ...progress, level: 90 } },
    ]);
    assert.notEqual(auditRosterFingerprint([yae]), sameIds);
    assert.equal(
      auditRosterFingerprint([yae, beidou]),
      auditRosterFingerprint([beidou, yae]),
    );
    assert.equal(
      auditRosterFingerprint([yae]),
      auditRosterFingerprint([{ ...yae }]),
    );
    const armed = {
      ...yae,
      progress: {
        ...progress,
        level: 80,
        weapon: {
          key: "StaffOfHoma",
          level: 80,
          ascension: 6,
          refinement: 1,
        },
      },
    } as CharacterOwned;
    assert.notEqual(
      auditRosterFingerprint([yae]),
      auditRosterFingerprint([armed]),
    );
    // Two elements can have the same talents but not the same icons.
    const as = (element: "Anemo" | "Geo") => ({
      ...yae,
      progress: { ...progress, element },
    });
    assert.notEqual(
      auditRosterFingerprint([as("Anemo")]),
      auditRosterFingerprint([as("Geo")]),
    );
  });

  it("does not treat an ungraded roster as finished", () => {
    const staleOnly = [
      row("Yae", "ungraded", { reason: "stale" }),
      row("Beidou", "ungraded", { reason: "stale" }),
    ];
    assert.deepEqual(
      buildNextRows(staleOnly, new Map()).map((r) => r.nameId),
      [],
    );
    assert.equal(
      auditEmptyQueueMessage(staleOnly),
      "Couldn’t grade 2 characters — Builds data is out of date.",
    );

    const mixed = [
      row("A", "built_well"),
      row("B", "ungraded", { reason: "missing" }),
    ];
    assert.equal(
      auditEmptyQueueMessage(mixed),
      "1 character meets their Builds targets. Couldn’t grade 1 character — Builds data is missing.",
    );
    // Only owned, nothing checked: not a finished build.
    assert.equal(
      auditEmptyQueueMessage([
        ...mixed,
        { ...row("C", "built_well"), levelsKnown: false },
      ]),
      auditEmptyQueueMessage(mixed),
    );
    assert.equal(
      auditEmptyQueueMessage([
        row("A", "built_well"),
        { ...row("C", "built_well"), levelsKnown: false },
      ]),
      "1 character meets their Builds targets.",
    );
    assert.equal(
      auditEmptyQueueMessage([row("A", "built_well"), row("B", "built_well")]),
      "Everyone meets their Builds targets.",
    );
    assert.equal(
      auditUngradedNote([
        row("A", "needs_work"),
        row("Yae", "ungraded", { reason: "stale" }),
        row("C", "ungraded", { reason: "missing" }),
      ]),
      "Couldn’t grade 2 characters — Builds data is missing or out of date.",
    );
    assert.equal(
      auditEmptyQueueMessage([row("A", "ungraded", { reason: "error" })]),
      "Couldn’t grade 1 character — Builds didn’t load.",
    );
  });

  it("labels weapon steps so they can't read as character level", () => {
    assert.equal(
      auditStepLabel({ kind: "level", current: 80, target: 90 }),
      "Lv 80 → Lv 90",
    );
    assert.equal(
      auditStepLabel({ kind: "weapon_level", current: 80, target: 90 }),
      "Weapon Lv 80 → Lv 90",
    );
  });

  it("grades only owned characters and marks summary errors ungraded", () => {
    const roster = [
      {
        name_id: "Hutao",
        name: "Hu Tao",
        isOwned: true,
        progress,
      },
      { name_id: "Amber", name: "Amber", isOwned: false },
    ] as CharacterOwned[];
    const rows = gradeAuditRoster({
      roster,
      weapons: [],
      artifacts: [],
      summaryFor: () => null,
      summaryError: true,
      resolvers: {},
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.nameId, "Hutao");
    assert.equal(rows[0]?.grade.bucket, "ungraded");
    assert.equal(rows[0]?.grade.ungradedReason, "error");
    assert.equal(rows[0]?.progress.level, 90);
  });

  it("puts artifact-only problems in Build next only when the checks are on", () => {
    const builds = {
      key: "Mavuika",
      upToDate: true,
      weapons: [],
      sets: [{ key: "ObsidianCodex", count: 4, teams: 10 }],
      main_stats: { sands: [], goblet: [], circlet: [] },
      stat_recommendations: { mode: "checklist", teams: 4, delta_stats: [] },
    } as unknown as CharacterIndex;
    const offSet: InventoryArtifact = {
      setKey: "GildedDreams",
      slotKey: "flower",
      level: 20,
      rarity: 5,
      mainStatKey: "hp",
      location: "Mavuika",
      lock: false,
      substats: [],
    };
    const graded = (artifactChecks: boolean) =>
      gradeAuditRoster({
        roster: [
          {
            name_id: "Mavuika",
            name: "Mavuika",
            isOwned: true,
            progress,
          } as CharacterOwned,
        ],
        weapons: [],
        artifacts: [offSet],
        artifactChecks,
        summaryFor: () => builds,
        summaryError: false,
        resolvers: {},
      });
    const noUsage = new Map<string, number>();

    const on = graded(true);
    assert.equal(on[0]?.artifacts?.set.ok, false);
    assert.equal(buildNextRows(on, noUsage).length, 1);
    assert.equal(onTrackRows(on).length, 0);

    const off = graded(false);
    assert.equal(off[0]?.artifacts, null);
    assert.equal(buildNextRows(off, noUsage).length, 0);
    assert.equal(onTrackRows(off).length, 1);
  });

  it("leaves out whatever the roster has no data for", () => {
    const builds = {
      key: "Mavuika",
      upToDate: true,
      weapons: [{ key: "Homa", count: 4 }],
      sets: [],
      main_stats: { sands: [], goblet: [], circlet: [] },
      weapon_level_importance: {
        weapons: [
          {
            key: "Homa",
            teams: 4,
            mean_pct_drop: 6,
            median_pct_drop: 6,
            tier: "high",
          },
        ],
      },
    } as unknown as CharacterIndex;
    const untouched: RosterProgress = {
      level: 1,
      ascension: 0,
      constellation: 2,
      talents: { normal: 1, skill: 1, burst: 1 },
      weapon: null,
    };
    const graded = (...saved: (RosterProgress | null)[]) =>
      gradeAuditRoster({
        roster: saved.map(
          (progress, i) =>
            ({
              name_id: `C${i}`,
              name: `C${i}`,
              isOwned: true,
              progress,
            }) as CharacterOwned,
        ),
        weapons: [],
        artifacts: [],
        summaryFor: () => builds,
        summaryError: false,
        resolvers: {},
      });
    const lists = (rows: AuditRow[]) => ({
      next: buildNextRows(rows, new Map()).length,
      done: onTrackRows(rows).length,
      skipped: skippedRows(rows).length,
    });
    const skipped = { next: 0, done: 0, skipped: 1 };

    assert.deepEqual(lists(graded(null)), skipped);
    // Editors save level 1 when only the constellation was set.
    assert.deepEqual(lists(graded(untouched)), skipped);

    // After an import, level 1 is the character's real level.
    const homa = { key: "Homa", level: 80, ascension: 6, refinement: 1 };
    // One added by hand since then still has none.
    const imported = graded(
      { ...untouched, weapon: homa },
      { ...progress, weapon: homa },
      untouched,
    );
    assert.deepEqual(
      imported.map((row) => row.levelsKnown),
      [true, true, false],
    );

    // A weapon without levels is graded on its own.
    const rows = graded({ ...untouched, weapon: homa });
    assert.equal(lists(rows).next, 1);
    assert.deepEqual(
      rows[0]?.grade.goals.map((goal) => goal.kind),
      ["weapon_level"],
    );
  });
});
