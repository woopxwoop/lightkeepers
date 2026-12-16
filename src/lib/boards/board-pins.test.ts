/**
 * Build-your-board offers (ADR-0014), driven through the real Abyss solver.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AbyssTeam } from "../definitions.ts";
import { abyssEndgameSolver } from "./abyss-board.ts";
import { buildEndgameBoard, firstCompleteBoard } from "./endgame-board.ts";
import { pinTeam, slotAlternatives, slotMarks } from "./board-pins.ts";

function team(
  team_key: string,
  members: string[],
  usage_rate: number,
  field_1_rate: number,
  field_2_rate: number,
): AbyssTeam {
  return {
    team_key,
    members,
    members_names: members,
    usage_rate,
    usage_total: 1,
    field_1_rate,
    field_2_rate,
    has_total: 1,
    version_number: 1,
  } as AbyssTeam;
}

// Owned: a–n. Best board: T1 top, T2 bottom.
const T1 = team("T1", ["a", "b", "c", "d"], 90, 80, 5);
const T2 = team("T2", ["e", "f", "g", "h"], 80, 20, 80);
const T3 = team("T3", ["a", "e", "i", "j"], 70, 90, 10);
const T4 = team("T4", ["k", "l", "m", "n"], 60, 30, 70);
/** Pinning this on top leaves the bottom half with nothing that fits. */
const T7 = team("T7", ["e", "f", "g", "k"], 50, 90, 10);
/** Unowned (x, y, z, w). */
const T5 = team("T5", ["x", "y", "z", "w"], 95, 90, 10);

const owned = new Set("abcdefghijklmn".split(""));
const ownedTeams = [T1, T2, T3, T4, T7];
const solver = abyssEndgameSolver({
  ownedTeams,
  allTeams: [...ownedTeams, T5],
  ownedNames: owned,
});

function keys(view: ReturnType<typeof buildEndgameBoard>, slot: string) {
  return view.alternatives[slot]!.map((alt) => alt.team.team_key);
}

describe("buildEndgameBoard", () => {
  it("opens on the best board with nothing pinned", () => {
    const view = buildEndgameBoard(solver, {});
    assert.deepEqual(
      view.current!.assignments.map((a) => a.team.team_key),
      ["T1", "T2"],
    );
    assert.equal(view.marks.top!.state, null);
    assert.equal(view.marks.bottom!.state, null);
  });

  it("offers only teams that keep every other slot filled with owned teams", () => {
    const view = buildEndgameBoard(solver, {});
    const top = keys(view, "top");
    assert.ok(top.includes("T3"));
    assert.ok(!top.includes("T5"), "unowned team offered");
    assert.ok(!top.includes("T7"), "team that empties the other half offered");
    assert.equal(view.alternatives.top![0]!.inUse, true);
    assert.equal(view.alternatives.top![0]!.team.team_key, "T1");
  });

  it("tags the knock-on change and marks pick / adjusted after pinning", () => {
    const before = buildEndgameBoard(solver, {});
    const t3 = before.alternatives.top!.find((a) => a.team.team_key === "T3")!;
    assert.deepEqual(t3.changes, ["bottom"]);

    const view = buildEndgameBoard(solver, { top: "T3" });
    assert.equal(view.current!.assignments[0]!.team.team_key, "T3");
    assert.equal(view.current!.assignments[1]!.team.team_key, "T4");
    assert.equal(view.marks.top!.state, "pick");
    assert.equal(view.marks.bottom!.state, "adjusted");
    assert.deepEqual(view.marks.bottom!.movedIn, ["k", "l", "m", "n"]);
  });

  it("drops pins that no longer produce a board", () => {
    const view = buildEndgameBoard(solver, { top: "T5" });
    assert.deepEqual(view.pins, {});
    assert.equal(view.current, view.best);
  });
});

describe("slotAlternatives", () => {
  const view = buildEndgameBoard(solver, {});
  const offers = (candidates: AbyssTeam[]) =>
    slotAlternatives({
      slot: "top",
      slots: ["top", "bottom"],
      pins: {},
      current: view.current!,
      candidates,
      solve: solver.solve,
      maxMissing: 0,
    }).map((alt) => [alt.team.team_key, alt.inUse, alt.best]);

  it("marks the top-ranked offer as best", () => {
    assert.deepEqual(offers([T1, T3]), [
      ["T1", true, true],
      ["T3", false, false],
    ]);
  });

  it("never marks an in-use team the ranking missed", () => {
    assert.deepEqual(offers([T3]), [
      ["T1", true, false],
      ["T3", false, true],
    ]);
  });
});

describe("pinTeam", () => {
  const best = buildEndgameBoard(solver, {}).best;

  it("treats using the best team with nothing else pinned as a reset", () => {
    assert.deepEqual(pinTeam({ top: "T3" }, "top", "T1", best), {});
  });

  it("keeps other pins when picking", () => {
    assert.deepEqual(pinTeam({ top: "T3" }, "bottom", "T4", best), {
      top: "T3",
      bottom: "T4",
    });
  });
});

describe("slotMarks", () => {
  it("leaves unchanged slots unmarked", () => {
    const best = buildEndgameBoard(solver, {}).best;
    const marks = slotMarks(best, best, {}, ["top", "bottom"]);
    assert.deepEqual(marks.top, { state: null, movedIn: [] });
  });
});

describe("firstCompleteBoard", () => {
  it("keeps a complete board, including a filled fallback", () => {
    const board = { unfilled: [] as string[] };
    assert.equal(firstCompleteBoard([{ unfilled: ["top"] }, board]), board);
  });

  it("is undefined when every board is missing a slot", () => {
    assert.equal(firstCompleteBoard([]), undefined);
    assert.equal(firstCompleteBoard([{ unfilled: ["middle"] }]), undefined);
  });
});
