/**
 * The Traveler's elements, on random runs of everything that can change them:
 * switching, editing, app uploads, GOOD files, saving and loading.
 *
 * The rule: a constellation or talent is only ever shown under the element it
 * was set for, and level, ascension and weapon change only when an edit or
 * import says so. Checked against a plain model with one row per element.
 *
 * Run: pnpm exec tsx --test src/lib/roster/traveler-elements.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  CharacterOwned,
  RosterElementProgress,
  RosterProgress,
} from "../definitions.ts";
import { goalsAfterRoster } from "../planner/goals-from-roster.ts";
import {
  createCharacterGoal,
  emptyGoalsState,
} from "../planner/calculator-goals.ts";
import { requireRosterEntries } from "../server/validation/roster.ts";
import { parseRosterDoc, rosterDocOf } from "../sync/roster-doc.ts";
import { prng } from "../testing/prng.ts";
import {
  TRAVELER_GUIDE_ELEMENTS,
  type TravelerGuideElement,
} from "../utils.ts";
import { serializeGoodDocument } from "./good-export.ts";
import { applyGoodRoster, parseGoodRoster } from "./good-import.ts";
import {
  cloneRosterProgress,
  parseRosterProgress,
  rosterProgressForNameId,
} from "./roster-progress.ts";
import {
  activateConstellation,
  progressWithExactLevel,
  stepTalent,
} from "./roster-progress-edit.ts";
import { diffRostersForSync } from "./roster-sync-diff.ts";
import {
  knownTravelerElements,
  switchTravelerElement,
} from "./traveler-elements.ts";

const START: RosterElementProgress = {
  constellation: 0,
  talents: { normal: 1, skill: 1, burst: 1 },
};
const traveler = (progress: RosterProgress | null) =>
  ({
    name_id: "PlayerBoy",
    name: "Traveler",
    // The catalog's own element, which says nothing about the player's.
    element: "Pyro",
    isOwned: true,
    progress,
  }) as unknown as CharacterOwned;

type Rng = ReturnType<typeof prng>["int"];
const kit = (int: Rng): RosterElementProgress => ({
  constellation: int(7),
  talents: { normal: 1 + int(10), skill: 1 + int(10), burst: 1 + int(10) },
});
const record = (
  key: string,
  { constellation, talents }: RosterElementProgress,
  level: number,
) => ({
  key,
  level,
  ascension: 6,
  constellation,
  talent: {
    auto: talents.normal,
    skill: talents.skill,
    burst: talents.burst,
  },
});
const upload = (progress: RosterProgress | null, characters: object[]) => {
  const parsed = parseGoodRoster({ format: "GOOD", characters });
  assert.ok(parsed.ok);
  return applyGoodRoster([traveler(progress)], parsed.characters)[0]!.progress!;
};

describe("the Traveler's elements", () => {
  it("never mixes elements or loses one, whatever happens in between", () => {
    const seen = { several: 0, plain: 0, switched: 0 };
    for (let seed = 0; seed < 600; seed++) {
      const { int } = prng(seed);
      const pick = () =>
        TRAVELER_GUIDE_ELEMENTS[int(TRAVELER_GUIDE_ELEMENTS.length)]!;
      const model = new Map<TravelerGuideElement, RosterElementProgress>();
      let selected: TravelerGuideElement | undefined;
      let level = 80;
      let progress = upload(null, [record("Traveler", kit(int), level)]);
      let unlabelled: RosterElementProgress | null = {
        constellation: progress.constellation,
        talents: progress.talents,
      };

      for (let step = 0; step < 14; step++) {
        const action = int(7);
        const at = `seed ${seed}, step ${step}, action ${action}`;
        if (action === 0) {
          const to = pick();
          progress = switchTravelerElement(progress, to);
          if (unlabelled) model.set(to, unlabelled);
          unlabelled = null;
          selected = to;
          seen.switched++;
        } else if (action === 1) {
          const count = 1 + int(3);
          const file = new Map(
            Array.from({ length: count }, () => [pick(), kit(int)] as const),
          );
          level = 81 + int(10);
          progress = upload(
            progress,
            [...file].map(([el, k]) => record(`Traveler${el}`, k, level)),
          );
          unlabelled = null;
          for (const [el, k] of file) model.set(el, k);
          if (!selected || !file.has(selected)) {
            assert.ok(file.has(progress.element!), at);
            selected = progress.element!;
          }
          if (file.size > 1) seen.several++;
        } else if (action === 2) {
          const own = kit(int);
          progress = upload(progress, [record("Traveler", own, level)]);
          if (selected) model.set(selected, own);
          else unlabelled = own;
          seen.plain++;
        } else if (action === 3) {
          progress = activateConstellation(progress, 1 + int(6));
          const next = {
            constellation: progress.constellation,
            talents: progress.talents,
          };
          if (selected) model.set(selected, next);
          else unlabelled = next;
        } else if (action === 4) {
          progress = stepTalent(progress, "skill", int(2) ? 1 : -1) ?? progress;
          const next = {
            constellation: progress.constellation,
            talents: progress.talents,
          };
          if (selected) model.set(selected, next);
          else unlabelled = next;
        } else if (action === 5) {
          const typed = 81 + int(10);
          progress =
            progressWithExactLevel(progress, String(typed)) ?? progress;
          level = typed;
        } else {
          // Saved, stored as jsonb (which reorders keys) and read back.
          const doc = rosterDocOf([traveler(progress)]);
          const stored = requireRosterEntries(JSON.parse(JSON.stringify(doc)));
          const { otherElements, ...rest } = stored[0]!.progress!;
          const jsonb = {
            ...(otherElements && {
              otherElements: Object.fromEntries(
                Object.entries(otherElements).reverse(),
              ),
            }),
            ...rest,
          };
          const [read] = parseRosterDoc([{ ...stored[0], progress: jsonb }]);
          assert.equal(JSON.stringify([read]), JSON.stringify(doc), at);
          progress = read!.progress!;
        }

        // The save bar compares these as text, so the order must not vary.
        assert.equal(
          JSON.stringify(cloneRosterProgress(progress)),
          JSON.stringify(parseRosterProgress(progress)),
          at,
        );
        assert.equal(progress.element, selected, at);
        assert.equal(progress.level, level, at);
        const own: RosterElementProgress = selected
          ? (model.get(selected) ?? START)
          : unlabelled!;
        assert.equal(progress.constellation, own.constellation, at);
        assert.deepEqual(progress.talents, own.talents, at);
        const known = knownTravelerElements(progress);
        for (const element of TRAVELER_GUIDE_ELEMENTS) {
          if (!selected) {
            assert.deepEqual(known, {}, at);
            break;
          }
          const want = model.get(element) ?? START;
          assert.deepEqual(known[element] ?? START, want, `${at} ${element}`);
          // The planner's goal for an element starts from that element.
          const goal = rosterProgressForNameId(
            [traveler(progress)],
            `PlayerBoy-${element}`,
          )!;
          assert.equal(goal.level, level, at);
          assert.deepEqual(goal.talents, want.talents, `${at} ${element}`);
        }
      }
    }
    for (const [what, count] of Object.entries(seen)) {
      assert.ok(count > 300, what);
    }
  });

  const geo: RosterProgress = {
    level: 90,
    ascension: 6,
    constellation: 6,
    talents: { normal: 9, skill: 9, burst: 9 },
    weapon: { key: "DullBlade", level: 1, ascension: 0, refinement: 1 },
    element: "Geo",
    otherElements: {
      Cryo: { constellation: 2, talents: { normal: 1, skill: 6, burst: 6 } },
    },
  };

  it("switches without touching what the elements share", () => {
    const cryo = switchTravelerElement(geo, "Cryo");
    assert.deepEqual(
      [cryo.level, cryo.ascension, cryo.weapon],
      [geo.level, geo.ascension, geo.weapon],
    );
    assert.deepEqual(switchTravelerElement(cryo, "Geo"), geo);
  });

  it("exports the selected element", () => {
    const { characters } = serializeGoodDocument({ roster: [traveler(geo)] });
    assert.equal(characters?.[0]?.key, "TravelerGeo");
    const cryo = switchTravelerElement(geo, "Cryo");
    const next = serializeGoodDocument({ roster: [traveler(cryo)] });
    assert.equal(next.characters?.[0]?.key, "TravelerCryo");
  });

  it("raises only the goals of the element that was uploaded", () => {
    const goals = (["Geo", "Cryo"] as const).map((element) =>
      createCharacterGoal(`PlayerBoy-${element}`),
    );
    const progress = upload(null, [
      record("TravelerGeo", { constellation: 0, talents: geo.talents }, 90),
    ]);
    const after = goalsAfterRoster(
      { ...emptyGoalsState(), goals },
      [traveler(progress)],
      null,
    ).goals.map((goal) => (goal.kind === "character" ? goal.start : null));
    assert.deepEqual(after[0]?.talents, geo.talents);
    assert.deepEqual(after[1]?.talents, START.talents);
    assert.equal(after[1]?.level, 90);
  });

  it("asks about another device's change to any element", () => {
    const other = { ...geo, otherElements: undefined };
    assert.equal(
      diffRostersForSync([traveler(geo)], [traveler(geo)]).length,
      0,
    );
    const [diff] = diffRostersForSync([traveler(geo)], [traveler(other)]);
    assert.equal(diff?.localProgress?.elements, "Geo · Cryo C2 1/6/6");
    assert.equal(diff?.cloudProgress?.elements, "Geo");
  });

  it("refuses elements for others, unknown ones and the selected one twice", () => {
    const save = (name_id: string, extra: object) =>
      requireRosterEntries([
        { name_id, isOwned: true, progress: { ...geo, ...extra } },
      ]);
    const cryo = geo.otherElements!.Cryo;
    assert.deepEqual(save("PlayerBoy", {})[0]?.progress, geo);
    assert.throws(() => save("Albedo", {}));
    assert.throws(() => save("PlayerBoy", { element: "Metal" }));
    assert.throws(() => save("PlayerBoy", { element: undefined }));
    assert.throws(() => save("PlayerBoy", { otherElements: { Geo: cryo } }));
    assert.throws(() => save("PlayerBoy", { otherElements: { Metal: cryo } }));
    assert.throws(() =>
      save("PlayerBoy", {
        otherElements: { Cryo: { ...cryo, constellation: 7 } },
      }),
    );
  });
});
