import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AccountBuildGrade } from "./account-build-grade.ts";
import type { ArtifactAudit } from "./artifact-audit.ts";
import type { AuditRow } from "./audit-grades.ts";
import {
  auditFilterCounts,
  auditFilterRows,
  auditRowTags,
  auditSelectedRow,
  auditStepMeter,
  auditUsageLabel,
} from "./audit-view.ts";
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
    aside: [],
    priority: 0,
    ungradedReason: null,
  };
}

function artifacts(over: Partial<ArtifactAudit> = {}): ArtifactAudit {
  return {
    set: { ok: true, detail: "4pc" },
    mains: [],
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
  opts: { steps?: AccountBuildGrade["adviceSteps"]; artifacts?: ArtifactAudit | null } = {},
): AuditRow {
  return {
    character: { name_id: nameId, name: nameId, isOwned: true } as CharacterOwned,
    nameId,
    sortName: nameId,
    grade: grade(bucket, opts.steps),
    progress: {} as AuditRow["progress"],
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
  artifacts: artifacts({ er: { ok: false, detail: "140%" } }),
});
const buildNext = [levelsOnly, both, artifactsOnly];
const onTrack = [row("D", "built_well")];

describe("audit-view filters", () => {
  it("splits Build next into levels and artifacts, keeping its order", () => {
    const ids = (rows: readonly AuditRow[]) => rows.map((r) => r.nameId);
    assert.deepEqual(ids(auditFilterRows("next", buildNext, onTrack)), ["A", "B", "C"]);
    assert.deepEqual(ids(auditFilterRows("levels", buildNext, onTrack)), ["A", "B"]);
    assert.deepEqual(ids(auditFilterRows("artifacts", buildNext, onTrack)), ["B", "C"]);
    assert.deepEqual(ids(auditFilterRows("done", buildNext, onTrack)), ["D"]);
  });

  it("counts each filter", () => {
    assert.deepEqual(auditFilterCounts(buildNext, onTrack), {
      next: 3,
      levels: 2,
      artifacts: 2,
      done: 1,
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
    assert.deepEqual(auditRowTags(levelsOnly), [{ text: "1 level step", tone: "plain" }]);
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
        auto: gain(1.5),
        skill: gain(3),
        burst: gain(0),
        priority: ["skill", "auto", "burst"],
      },
    } as unknown as CharacterIndex;
    const tags = (steps: AccountBuildGrade["adviceSteps"]) =>
      auditRowTags({ grade: grade("needs_work", steps), artifacts: null, builds });
    const auto = { kind: "normal", current: 9, target: 10 } as const;
    const skill = { kind: "skill", current: 9, target: 10 } as const;

    it("names the crown's tier", () => {
      assert.deepEqual(tags([auto]), [{ text: "Crown · Solid", tone: "plain" }]);
    });

    it("uses the best of several", () => {
      assert.deepEqual(tags([auto, skill]), [
        { text: "2 crowns · Major", tone: "plain" },
      ]);
    });

    it("counts steps while anything else is unfinished", () => {
      assert.deepEqual(tags([{ ...auto, current: 8 }, skill]), [
        { text: "2 level steps", tone: "plain" },
      ]);
    });
  });

  it("names a single artifact problem", () => {
    assert.deepEqual(auditRowTags(artifactsOnly), [{ text: "✗ ER", tone: "strong" }]);
  });

  it("summarises several artifact problems", () => {
    const many = row("E", "built_well", {
      artifacts: artifacts({
        set: { ok: false, detail: "" },
        er: { ok: false, detail: "" },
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

describe("auditStepMeter", () => {
  it("places current and target on the kind's scale", () => {
    const meter = auditStepMeter({ kind: "level", current: 80, target: 90 });
    assert.equal(meter.label, "Level");
    assert.equal(meter.currentPct, 89);
    assert.equal(meter.targetPct, 100);
    assert.equal(meter.reached, false);
  });

  it("marks a met goal reached", () => {
    assert.equal(auditStepMeter({ kind: "burst", current: 10, target: 9 }).reached, true);
  });

  it("stretches the scale for a target past it", () => {
    const meter = auditStepMeter({ kind: "skill", current: 10, target: 13 });
    assert.equal(meter.targetPct, 100);
    assert.equal(meter.currentPct, 77);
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
