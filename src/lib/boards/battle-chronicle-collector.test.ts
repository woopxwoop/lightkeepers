import assert from "node:assert/strict";
import { it } from "node:test";
import { battleChronicleCollector } from "#lib/boards/battle-chronicle-collector.js";

const API = "https://sg-public-api.hoyolab.com/event/game_record/genshin/api";
const receivedAt = new Date("2026-12-22T00:00:00Z");
const ok = (data: unknown) => ({ retcode: 0, data });

/** What the page loads for one game account. */
function responses(uid: string) {
  const get = (path: string, data: unknown, query = "") => ({
    url: `${API}/${path}?server=os_usa&role_id=${uid}${query}`,
    request: null,
    receivedAt,
    payload: ok(data),
  });
  return {
    count: (avatar_number: number) =>
      get("index", { stats: { avatar_number } }),
    list: (...ids: number[]) => ({
      url: `${API}/character/list`,
      request: JSON.stringify({ server: "os_usa", role_id: uid }),
      receivedAt,
      payload: ok({ list: ids.map((id) => ({ id })) }),
    }),
    abyss: (cycle: 1 | 2) =>
      get(
        "spiralAbyss",
        {
          schedule_id: 100 + cycle,
          end_time: "1797325199",
          floors: [{ index: 12, levels: [] }],
        },
        `&schedule_type=${cycle}`,
      ),
    theater: get("role_combat", { data: [], tarot_card_state: {} }),
    stygian: get("hard_challenge", {
      data: [{ single: { has_data: false }, mp: {} }],
    }),
  };
}
const one = responses("800000001");
const two = responses("800000002");

it("reads the characters whichever of the list and count comes first", () => {
  for (const order of [
    [one.count(2), one.list(11, 12)],
    [one.list(11, 12), one.count(2)],
  ]) {
    const refresh = battleChronicleCollector();
    assert.deepEqual(
      order.map((response) => refresh.add(response).read),
      [undefined, "characters"],
    );
  }
});

it("waits past a filtered list, and keeps the full one after it", () => {
  const refresh = battleChronicleCollector();
  refresh.add(one.count(2));
  refresh.add(one.list(11));
  assert.equal(refresh.hasCharacters(), false);
  assert.equal(refresh.add(one.list(11, 12)).read, "characters");
  refresh.add(one.list(11));
  assert.equal(refresh.hasCharacters(), true);

  // The same when the count comes last.
  const late = battleChronicleCollector();
  late.add(one.list(11, 12));
  late.add(one.list(11));
  assert.equal(late.add(one.count(2)).read, "characters");
});

it("completes only with both Abyss cycles, every mode and the characters", () => {
  const refresh = battleChronicleCollector();
  const steps = [
    one.abyss(2),
    one.theater,
    one.count(1),
    one.stygian,
    one.abyss(1),
  ];
  for (const step of steps) {
    refresh.add(step);
    assert.equal(refresh.isComplete(), false);
  }
  assert.deepEqual(refresh.missing(), []);
  assert.throws(() => refresh.result(), /refreshedAt/);
  const readAt = new Date("2026-12-21T00:00:00Z");
  refresh.add({ ...one.list(11), receivedAt: readAt });
  assert.equal(refresh.isComplete(), true);

  // Later responses can't change what is being saved.
  assert.deepEqual(refresh.add(two.count(5)), { restarted: false });
  const result = refresh.result();
  assert.equal(result.refreshedAt, readAt.toISOString());
  assert.deepEqual(result.ownedCharacterIds, [11]);
  assert.deepEqual(
    result.abyss.seasons.map((season) => season.scheduleId),
    ["101", "102"],
  );
  assert.doesNotMatch(JSON.stringify(result), /80000000/);
});

it("starts over for another game account", () => {
  const refresh = battleChronicleCollector();
  assert.equal(refresh.add(one.count(1)).restarted, false);
  for (const step of [one.list(11), one.theater, one.stygian, one.abyss(1)]) {
    refresh.add(step);
  }
  assert.equal(refresh.add(two.abyss(2)).restarted, true);
  assert.equal(refresh.hasCharacters(), false);
  assert.deepEqual(refresh.missing(), ["abyss", "theater", "stygian"]);
  // The first account's count must not vouch for the second one's list.
  refresh.add(two.list(21));
  assert.equal(refresh.hasCharacters(), false);
});
