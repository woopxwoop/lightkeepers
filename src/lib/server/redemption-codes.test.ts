import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { NO_CODES } from "#lib/codes/redemption-codes.js";
import { fetchRedemptionCodes } from "./redemption-codes.ts";

describe("fetchRedemptionCodes", () => {
  afterEach(() => mock.restoreAll());
  const answer = (make: () => Response) =>
    mock.method(globalThis, "fetch", async () => make());

  it("has no codes while there is no file", async () => {
    answer(() => new Response("", { status: 404 }));
    assert.deepEqual(await fetchRedemptionCodes(), NO_CODES);
  });

  it("throws on a failure or a broken file, so neither is cached", async () => {
    answer(() => new Response("", { status: 500 }));
    await assert.rejects(fetchRedemptionCodes(), /HTTP 500/);
    answer(() => Response.json({ codes: [] }));
    await assert.rejects(fetchRedemptionCodes(), /malformed/);
  });
});
