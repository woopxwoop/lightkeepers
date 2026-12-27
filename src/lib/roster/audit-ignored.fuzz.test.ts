/**
 * Rule: ignoring characters gives the same audit as not owning them, and
 * ignoring no one gives the original audit back exactly.
 *
 * The slow version takes them out of the roster as "not owned" and grades
 * that. Levels matter: whether a level-1 character counts as known depends on
 * the rest of the roster.
 */
import assert from "node:assert/strict";
import { it } from "node:test";
import type { CharacterOwned, RosterProgress } from "../definitions.ts";
import type { CharacterIndex } from "../types/investment.ts";
import { prng } from "#lib/testing/prng.js";
import {
  auditEmptyQueueMessage,
  auditUngradedNote,
  buildNextRows,
  gradeAuditRoster,
  onTrackRows,
  skippedRows,
} from "./audit-grades.ts";
import { auditFilterCounts, splitIgnored } from "./audit-view.ts";

const NAMES = ["Furina", "Bennett", "Yelan", "Xingqiu", "Zhongli", "Albedo"];
const RUNS = Number(process.env.FUZZ_RUNS ?? 1500);

const summary = (key: string): CharacterIndex =>
  ({
    key,
    upToDate: true,
    weapons: [],
    sets: [{ key: "NoblesseOblige", count: 4, teams: 10 }],
    main_stats: { sands: [], goblet: [], circlet: [] },
  }) as unknown as CharacterIndex;

function audit(
  roster: readonly CharacterOwned[],
  hasBuilds: (key: string) => boolean,
) {
  const rows = gradeAuditRoster({
    roster,
    weapons: [],
    artifacts: [],
    summaryFor: (key) => (hasBuilds(key) ? summary(key) : null),
    summaryError: false,
    resolvers: {
      getWeaponStars: () => 4,
      getSetName: (key) => key,
      translateStat: (key) => key,
    },
  });
  const usage = new Map(NAMES.map((name, i) => [name, (i * 7) % 5]));
  const next = buildNextRows(rows, usage);
  const done = onTrackRows(rows);
  return {
    rows,
    next,
    done,
    counts: auditFilterCounts(next, done, 0),
    skipped: skippedRows(rows).length,
    empty: auditEmptyQueueMessage(rows),
    note: auditUngradedNote(rows),
  };
}

it("audits an ignored character like one the player doesn't own", () => {
  let mattered = 0;
  for (let seed = 1; seed <= RUNS; seed++) {
    const rng = prng(seed);
    const progress = (): RosterProgress | null => {
      const kind = rng.int(4);
      if (kind === 0) return null;
      const level = kind === 1 ? 1 : rng.int(2) ? 90 : 70;
      const talent = () => (kind === 1 ? 1 : 1 + rng.int(10));
      return {
        level,
        ascension: level === 1 ? 0 : level === 70 ? 5 : 6,
        constellation: 0,
        talents: { normal: talent(), skill: talent(), burst: talent() },
        weapon:
          rng.int(2) === 0
            ? null
            : {
                key: "Weapon",
                level: rng.int(2) ? 90 : 1,
                ascension: 6,
                refinement: 1,
              },
      };
    };
    const roster = NAMES.map(
      (name) =>
        ({
          name_id: name,
          name,
          isOwned: rng.int(5) > 0,
          progress: progress(),
        }) as CharacterOwned,
    );
    const gaps = new Set(NAMES.filter(() => rng.int(6) === 0));
    const hasBuilds = (key: string) => !gaps.has(key);
    const ignored = new Set(NAMES.filter(() => rng.int(3) === 0));
    const owned = roster.filter((c) => c.isOwned);

    const split = splitIgnored(owned, ignored);
    const fast = audit(split.checked, hasBuilds);
    const slow = audit(
      roster
        .map((c) => (ignored.has(c.name_id) ? { ...c, isOwned: false } : c))
        .filter((c) => c.isOwned),
      hasBuilds,
    );
    assert.deepEqual(fast, slow, `seed ${seed}`);
    assert.deepEqual(
      split.ignored.map((c) => c.name_id),
      NAMES.filter(
        (n) => ignored.has(n) && owned.some((c) => c.name_id === n),
      ).sort(),
      `seed ${seed}: only owned characters are listed`,
    );

    const before = audit(owned, hasBuilds);
    assert.deepEqual(
      audit(splitIgnored(owned, new Set()).checked, hasBuilds),
      before,
      `seed ${seed}: undone`,
    );
    const filtered = before.rows.filter((r) => !ignored.has(r.nameId));
    if (JSON.stringify(filtered) !== JSON.stringify(fast.rows)) mattered++;
  }
  // Hiding rows after grading isn't enough: these rosters show it.
  assert.ok(mattered > 0);
});

it("says no one is left when everyone is ignored", () => {
  assert.equal(auditEmptyQueueMessage([]), "No one left to check.");
});
