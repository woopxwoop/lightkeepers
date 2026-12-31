import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AccountBuildGrade } from "./account-build-grade.ts";
import type { ArtifactAudit } from "./artifact-audit.ts";
import type { AuditRow } from "./audit-grades.ts";
import {
  auditFilterCounts,
  auditFilterRows,
  auditFilters,
  auditRowTags,
  auditStepCrown,
  auditSelectedRow,
  auditStepMeter,
  auditStepOrder,
  auditUsageLabel,
} from "./audit-view.ts";
import { readEnum } from "../query-state.ts";
import type { CharacterOwned } from "../definitions.ts";
import type { CharacterIndex } from "../types/investment.ts";

function grade(
  bucket: AccountBuildGrade["bucket"],
  adviceSteps: AccountBuildGrade["adviceSteps"] = [],
): AccountBuildGrade {
  return {
    bucket,
    complete: true,
    axes: null,
    gaps: [],
    adviceSteps,
    goals: adviceSteps,
    advice: [],
    priority: 0,
    ungradedReason: null,
  };
}

function artifacts(over: Partial<ArtifactAudit> = {}): ArtifactAudit {
  return {
    set: { ok: true, detail: "4pc" },
    mains: [],
    critGear: { onFavonius: false, onCritRateSet: false },
    er: null,
    crit: null,
    rolls: null,
    pieces: [],
    weakPieces: 0,
    needsAttention: true,
    ...over,
  };
}

function row(
  nameId: string,
  bucket: AccountBuildGrade["bucket"],
  opts: {
    steps?: AccountBuildGrade["adviceSteps"];
    artifacts?: ArtifactAudit | null;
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
    grade: grade(bucket, opts.steps),
    progress: {} as AuditRow["progress"],
    levelsKnown: true,
    weaponKey: null,
    builds: null,
    artifacts: opts.artifacts ?? null,
  };
}

const levelsOnly = row("A", "needs_work", {
  steps: [{ kind: "skill", current: 8, target: 10 }],
});
const both = row("B", "needs_work", {
  artifacts: artifacts({ set: { ok: false, detail: "2pc" } }),
});
const artifactsOnly = row("C", "built_well", {
  artifacts: artifacts({
    crit: { ok: false, detail: "140%", have: 0, target: 50 },
  }),
});
const buildNext = [levelsOnly, both, artifactsOnly];
const onTrack = [row("D", "built_well")];

describe("audit-view filters", () => {
  it("splits Build next into levels and artifacts, keeping its order", () => {
    const ids = (rows: readonly AuditRow[]) => rows.map((r) => r.nameId);
    assert.deepEqual(ids(auditFilterRows("next", buildNext, onTrack)), [
      "A",
      "B",
      "C",
    ]);
    assert.deepEqual(ids(auditFilterRows("levels", buildNext, onTrack)), [
      "A",
      "B",
    ]);
    assert.deepEqual(ids(auditFilterRows("artifacts", buildNext, onTrack)), [
      "B",
      "C",
    ]);
    assert.deepEqual(ids(auditFilterRows("done", buildNext, onTrack)), ["D"]);
  });

  it("offers only Build next and On track without artifact checks", () => {
    assert.deepEqual(auditFilters(true, false), [
      "next",
      "levels",
      "artifacts",
      "done",
    ]);
    assert.deepEqual(auditFilters(false, false), ["next", "done"]);
    assert.deepEqual(auditFilters(false, true), ["next", "done", "ignored"]);
    for (const show of ["artifacts", "levels"]) {
      const address = new URL(`https://x.test/tools/audit?show=${show}`);
      assert.equal(
        readEnum(address, "show", auditFilters(false, false), "next"),
        "next",
      );
    }
  });

  it("counts each filter", () => {
    assert.deepEqual(auditFilterCounts(buildNext, onTrack, 4), {
      next: 3,
      levels: 2,
      artifacts: 2,
      done: 1,
      ignored: 4,
    });
  });
});

describe("auditSelectedRow", () => {
  it("honours a requested row the list has", () => {
    assert.equal(auditSelectedRow(buildNext, "C")?.nameId, "C");
  });

  it("falls back to the first row for a missing or stale request", () => {
    assert.equal(auditSelectedRow(buildNext, null)?.nameId, "A");
    assert.equal(auditSelectedRow(buildNext, "D")?.nameId, "A");
  });

  it("is null for an empty list", () => {
    assert.equal(auditSelectedRow([], "A"), null);
  });
});

describe("auditRowTags", () => {
  it("counts level steps", () => {
    assert.deepEqual(auditRowTags(levelsOnly), [
      { text: "1 level step", tone: "plain" },
    ]);
  });

  describe("when only crowns are left", () => {
    const gain = (pct: number) => ({
      teams: 2,
      mean_pct_gain: pct,
      median_pct_gain: pct,
      min_pct_gain: pct,
      max_pct_gain: pct,
    });
    const builds = {
      talent_crown_importance: {
        teams: 2,
        auto: gain(2.5),
        skill: gain(3),
        burst: gain(0),
        priority: ["skill", "auto", "burst"],
      },
    } as unknown as CharacterIndex;
    const tags = (steps: AccountBuildGrade["adviceSteps"]) =>
      auditRowTags({
        grade: grade("needs_work", steps),
        artifacts: null,
        builds,
      });
    const auto = { kind: "normal", current: 9, target: 10 } as const;
    const skill = { kind: "skill", current: 9, target: 10 } as const;

    const summary = (steps: AccountBuildGrade["adviceSteps"]) =>
      tags(steps).map((tag) =>
        "crown" in tag ? [tag.crown.gain, tag.count] : tag.text,
      );

    it("shows the crown and its gain", () => {
      assert.deepEqual(summary([auto]), [[2.5, 1]]);
    });

    it("uses the best of several", () => {
      assert.deepEqual(summary([auto, skill]), [[3, 2]]);
    });

    it("counts steps while anything else is unfinished", () => {
      assert.deepEqual(tags([{ ...auto, current: 8 }, skill]), [
        { text: "2 level steps", tone: "plain" },
      ]);
    });
  });

  it("names a single artifact problem", () => {
    assert.deepEqual(auditRowTags(artifactsOnly), [
      { text: "CRIT 0 → 50%", tone: "strong" },
    ]);
  });

  it("summarises several artifact problems", () => {
    const many = row("E", "built_well", {
      artifacts: artifacts({
        set: { ok: false, detail: "" },
        crit: { ok: false, detail: "", have: 0, target: 50 },
        er: { ok: false, detail: "", have: 0, target: 50 },
      }),
    });
    assert.deepEqual(auditRowTags(many), [
      { text: "Artifacts · 2 issues", tone: "strong" },
    ]);
  });

  it("says nothing about artifacts that pass", () => {
    const fine = row("F", "built_well", {
      artifacts: artifacts({ needsAttention: false }),
    });
    assert.deepEqual(auditRowTags(fine), []);
  });
});

describe("auditStepCrown", () => {
  const builds = {
    talent_crown_importance: {
      teams: 2,
      burst: { teams: 2, mean_pct_gain: 1.4, median_pct_gain: 1.4 },
      skill: { teams: 2, mean_pct_gain: 0.5, median_pct_gain: 0.5 },
    },
  } as unknown as CharacterIndex;

  it("keeps an optional crown on a met talent until it is crowned", () => {
    const at = (current: number) =>
      auditStepCrown({ kind: "burst", current }, builds)?.need;
    assert.equal(at(9), "optional");
    assert.equal(at(10), undefined);
  });

  it("is null for small gains and for steps that aren't talents", () => {
    assert.equal(auditStepCrown({ kind: "skill", current: 9 }, builds), null);
    assert.equal(auditStepCrown({ kind: "level", current: 9 }, builds), null);
  });
});

describe("auditStepMeter", () => {
  it("has a short label and keeps the full name", () => {
    const meter = auditStepMeter({ kind: "burst", current: 9, target: 10 });
    assert.equal(meter.label, "Burst");
    assert.equal(meter.name, "Elemental Burst");
  });

  it("places current and target on the kind's scale", () => {
    const meter = auditStepMeter({ kind: "level", current: 80, target: 90 });
    assert.equal(meter.label, "Level");
    assert.equal(meter.currentPct, 89);
    assert.equal(meter.targetPct, 100);
    assert.equal(meter.reached, false);
  });

  it("marks a met goal reached", () => {
    assert.equal(
      auditStepMeter({ kind: "burst", current: 10, target: 9 }).reached,
      true,
    );
  });

  it("stretches the scale for a target past it", () => {
    const meter = auditStepMeter({ kind: "skill", current: 10, target: 13 });
    assert.equal(meter.targetPct, 100);
    assert.equal(meter.currentPct, 77);
  });
});

describe("auditStepOrder", () => {
  it("reorders only the talents, by the guide", () => {
    const steps = (
      [
        "level",
        "ascension",
        "normal",
        "skill",
        "burst",
        "weapon_level",
      ] as const
    ).map((kind) => ({ kind }));
    const builds = {
      guide_priority: { override: false, talent_priority: ["burst", "skill"] },
    } as unknown as CharacterIndex;
    assert.deepEqual(
      auditStepOrder(steps, builds).map(({ kind }) => kind),
      ["level", "ascension", "burst", "skill", "normal", "weapon_level"],
    );
    assert.deepEqual(auditStepOrder(steps, null), steps);
  });
});

describe("auditUsageLabel", () => {
  it("formats like the tier list and hides zero", () => {
    assert.equal(auditUsageLabel(62.4), "62%");
    assert.equal(auditUsageLabel(4.25), "4.3%");
    assert.equal(auditUsageLabel(0), null);
    assert.equal(auditUsageLabel(undefined), null);
  });
});
