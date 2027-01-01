import assert from "node:assert/strict";
import { test } from "node:test";
import { random } from "./random.ts";
import { clock, reach, UNTRIED } from "./reach.ts";

type Event =
  "gone" | { goals: [] | null; offline: boolean; read_at?: number | null };

test("offline exactly while the last answer failed, in any order of events", () => {
  for (let seed = 0; seed < 500; seed++) {
    const below = random(seed);
    const past: Event[] = [];
    let now = UNTRIED;
    for (let i = 0; i < 30; i++) {
      const read_at = [undefined, null, 1_800_000_000 + i][below(3)];
      const events: Event[] = [
        "gone",
        { goals: null, offline: false, read_at },
        { goals: null, offline: true, read_at },
        { goals: [], offline: false, read_at },
      ];
      const event = events[below(4)]!;
      past.push(event);
      now = event === "gone" ? UNTRIED : reach(now, event);

      // The slow way: look back through everything for the last answer.
      const account = past.slice(past.lastIndexOf("gone") + 1) as Exclude<
        Event,
        "gone"
      >[];
      const last = account
        .filter(({ goals, offline }) => goals !== null || offline)
        .at(-1);
      const where = `seed ${seed}, event ${i}`;
      assert.equal(now.offline, last?.offline === true, where);
      assert.equal(now.online, last?.offline === false, where);
      assert.equal(now.readAt, last?.read_at ?? null, where);
    }
  }
});

test("the time has its date unless it was today", () => {
  const at = new Date(2027, 0, 1, 23, 16);
  const seconds = at.getTime() / 1000;
  const today = clock(seconds, new Date(2027, 0, 1, 23, 59).getTime());
  const later = clock(seconds, new Date(2027, 0, 2, 0, 1).getTime());
  assert.equal(
    today,
    at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
  );
  assert.notEqual(later, today);
  assert.match(
    later,
    new RegExp(at.toLocaleString(undefined, { month: "short" })),
  );
});
