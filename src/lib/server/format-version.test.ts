import assert from "node:assert/strict";
import { it } from "node:test";
import { isHttpError } from "@sveltejs/kit";
import { prng } from "../testing/prng.ts";
import { requireFormatVersion } from "./format-version.ts";

function serve(query: string, latest: number) {
  try {
    return requireFormatVersion(new URL("https://site/?" + query), latest);
  } catch (err) {
    if (!isHttpError(err)) throw err;
    if (err.status === 410)
      assert.equal(err.body.message, "Update the Lightkeepers Desktop App.");
    return err.status;
  }
}

it("defaults to version 1 even after the route changes", () => {
  assert.equal(serve("", 2), 1);
  assert.equal(serve("", 3), 410);
});

it("serves the previous format and rejects malformed or future versions", () => {
  assert.equal(serve("v=2", 3), 2);
  assert.equal(serve("v=3", 3), 3);
  assert.equal(serve("v=1", 3), 410);
  for (const v of ["", "0", "-1", "1.5", "1e0", "0x1", "+1", "1&v=1", "4"])
    assert.equal(serve("v=" + v, 3), 400, v);
});

// Missing v means 1. Serve positive integers in [L-1, L], return 410 for older ones and 400 otherwise.
it("matches the last two entries in the route's format history", () => {
  const random = prng(38);
  for (let i = 0; i < 1000; i++) {
    const latest = 1 + random.int(30);
    const history = Array.from({ length: latest }, (_, i) => i + 1);
    const n = random.int(latest + 6) - 2;
    const query = ["", "v=" + n, "v=" + n + ".5", "v=1&v=" + n][random.int(4)]!;
    const requested = query ? Number(query.slice(2)) : 1;
    const expected = history.slice(-2).includes(requested)
      ? requested
      : history.includes(requested)
        ? 410
        : 400;
    assert.equal(
      serve(query, latest),
      expected,
      JSON.stringify({ query, latest }),
    );
  }
});
