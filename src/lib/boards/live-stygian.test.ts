import assert from "node:assert/strict";
import { it } from "node:test";
import { prng } from "../testing/prng.ts";
import {
  liveStygianSchedule,
  usableClearTeam,
  liveFieldMessage,
} from "./live-stygian.ts";

const opens = Date.UTC(2026, 11, 23, 10);
const stamp = (ms: number) =>
  new Date(ms).toISOString().slice(0, 19).replace("T", " ");
const row = {
  schedule_id: 5269014,
  ys_stygian_version: null,
  created_at: "",
  challenge_name: "Winter",
  open_time: stamp(opens),
  close_time: stamp(opens + 100000),
  levels: [
    null,
    null,
    null,
    null,
    {
      levelConfigs: [1014061, 1012063, 1009061].map((id) => ({
        id,
        enLevelName: "Boss " + id,
        specialMonsterIcon: "icon",
      })),
    },
  ],
};
const measured = {
  scheduleId: 5269013,
  openTime: stamp(opens - 1000),
  closeTime: null,
  challengeName: null,
};
it("shows only the open, newer schedule in UTC", () => {
  const rng = prng(5269014);
  for (let i = 0; i < 1000; i++) {
    const offset = rng.int(160) - 30;
    const age = rng.int(5) - 2;
    const linked = rng.int(3) === 0;
    const live = liveStygianSchedule(
      { ...row, ys_stygian_version: linked ? 13 : null },
      { ...measured, openTime: stamp(opens - age * 1000) },
      13,
      opens + offset * 1000,
    );
    assert.equal(!!live, !linked && age > 0 && offset >= 0 && offset < 100);
  }
  const live = liveStygianSchedule(row, measured, 13, opens)!;
  assert.equal(live.openTime, "2026-12-23T10:00:00.000Z");
  assert.deepEqual(
    Object.values(live.enemies).map((e) => e.id),
    [1014061, 1012063, 1009061],
  );
  assert.throws(() =>
    liveStygianSchedule({ ...row, levels: [] }, measured, 13, opens),
  );
  assert.throws(() => liveStygianSchedule(null, measured, 13, opens));
});
it("No clears yet means no four-character clear for anyone", () => {
  const rng = prng(14);
  for (let i = 0; i < 1000; i++) {
    const teams = Array.from({ length: rng.int(8) }, () =>
      Array.from({ length: rng.int(6) }, () => String(rng.int(12))),
    );
    const any = teams.some(
      (ids) => ids.length === 4 && ids.every((id, i) => ids.indexOf(id) === i),
    );
    assert.equal(
      liveFieldMessage(teams.some(usableClearTeam)) === "No clears yet",
      !any,
    );
  }
  assert.equal(
    usableClearTeam(["PlayerBoy-Geo", "PlayerGirl-Anemo", "a", "b"]),
    false,
  );
});
