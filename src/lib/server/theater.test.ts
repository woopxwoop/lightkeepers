import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { e2eTheaterSeasons } from "#lib/e2e/fixtures.js";
import { fetchTheaterSeasons } from "./theater.ts";

describe("fetchTheaterSeasons", () => {
  afterEach(() => mock.restoreAll());

  it("rejects a malformed file, so it's never cached", async () => {
    const seasons = e2eTheaterSeasons(new Date());
    let body: unknown;
    mock.method(globalThis, "fetch", async () => Response.json(body));

    for (const bad of [
      { error: "oops" },
      [null],
      [{ seasonId: 1 }],
      [...seasons, { ...seasons[0], difficulties: [{ difficulty: 1 }] }],
    ]) {
      body = bad;
      await assert.rejects(fetchTheaterSeasons(), /malformed/);
    }

    body = seasons;
    assert.deepEqual(await fetchTheaterSeasons(), seasons);
  });
});
