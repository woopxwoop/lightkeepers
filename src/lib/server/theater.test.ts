import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { e2eTheaterSeasons } from "#lib/e2e/fixtures.js";
import type { TheaterSeason } from "#lib/types/theater.js";
import { fetchTheaterSeasons } from "./theater.ts";

describe("fetchTheaterSeasons", () => {
  afterEach(() => mock.restoreAll());

  it("rejects a malformed file, so it's never cached", async () => {
    const seasons = e2eTheaterSeasons(new Date());
    /** The fixture with one change inside its last (Lunar Mode) difficulty. */
    const broken = (
      change: (d: TheaterSeason["difficulties"][number]) => unknown,
    ) => {
      const copy = structuredClone(seasons);
      change(copy[0].difficulties[1]);
      return copy;
    };
    let body: unknown;
    mock.method(globalThis, "fetch", async () => Response.json(body));

    for (const bad of [
      { error: "oops" },
      [null],
      [{ seasonId: 1 }],
      [...seasons, { ...seasons[0], difficulties: [{ difficulty: 1 }] }],
      [{ ...seasons[0], difficulties: [] }],
      [{ ...seasons[0], guests: [null] }],
      broken((d) => Object.assign(d, { minLevel: "70" })),
      broken((d) => Object.assign(d.acts[0], { stages: undefined })),
      broken((d) => Object.assign(d.acts[0], { stages: [] })),
      broken((d) => Object.assign(d.acts[0].stages[0], { hints: undefined })),
      broken((d) => Object.assign(d.acts[0].stages[0], { id: "943" })),
      broken((d) => Object.assign(d, { difficultyId: null })),
      broken((d) => Object.assign(d.acts[0].stages[0], { enemies: [{}] })),
      broken((d) => Object.assign(d.arcana[0], { stage: undefined })),
    ]) {
      body = bad;
      await assert.rejects(fetchTheaterSeasons(), /malformed/);
    }

    body = seasons;
    assert.deepEqual(await fetchTheaterSeasons(), seasons);
  });
});
