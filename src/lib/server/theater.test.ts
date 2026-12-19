import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { fetchTheaterSeasons } from "./theater.ts";

describe("fetchTheaterSeasons", () => {
  afterEach(() => mock.restoreAll());

  it("rejects a file that isn't a list of seasons, so it's never cached", async () => {
    let body: unknown = { error: "oops" };
    mock.method(globalThis, "fetch", async () => Response.json(body));
    await assert.rejects(fetchTheaterSeasons(), /no seasons/);

    body = [{ seasonId: 1 }];
    assert.deepEqual(await fetchTheaterSeasons(), body);
  });
});
