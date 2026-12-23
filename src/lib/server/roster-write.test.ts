import assert from "node:assert/strict";
import { it } from "node:test";
import type { AccountDocWrite } from "./account-doc.ts";
import type { RosterEntry } from "./validation/roster.ts";
import { writeRosterPreservingElements } from "./roster-write.ts";

it("keeps Traveler elements through consecutive old-client saves and a stale write", async () => {
  const geo = { constellation: 4, talents: { normal: 1, skill: 7, burst: 8 } };
  const dendro = {
    constellation: 6,
    talents: { normal: 2, skill: 8, burst: 9 },
  };
  const shared = { level: 80, ascension: 5, weapon: null };
  const oldEntry = {
    name_id: "PlayerBoy",
    isOwned: true,
    progress: { ...shared, ...geo },
  };
  let saved: RosterEntry[] = [
    {
      ...oldEntry,
      progress: {
        ...oldEntry.progress,
        element: "Geo",
        otherElements: { Dendro: dendro },
      },
    },
  ];
  let rev = "1";
  const table = {
    async read() {
      return { data: saved, rev, error: null };
    },
    async write(
      _userId: string,
      columns: Record<string, unknown>,
      baseRev: string | null | undefined,
    ): Promise<AccountDocWrite> {
      assert.equal(baseRev, rev);
      saved = columns.roster as RosterEntry[];
      rev = String(Number(rev) + 1);
      return { status: "written", rev };
    },
  };
  for (const level of [81, 82]) {
    const roster = [
      {
        ...oldEntry,
        progress: { ...oldEntry.progress, level, talents: dendro.talents },
      },
    ];
    const result = await writeRosterPreservingElements(
      table,
      "user",
      roster,
      { roster },
      rev,
    );
    assert.equal(result.status, "written");
    assert.deepEqual(result.storedRoster, saved);
    assert.deepEqual(saved[0]?.progress, {
      ...roster[0]!.progress,
      ...geo,
      element: "Geo",
      otherElements: { Dendro: dendro },
    });
  }
  assert.deepEqual(
    await writeRosterPreservingElements(table, "user", [oldEntry], {}, "1"),
    { status: "conflict" },
  );
});
