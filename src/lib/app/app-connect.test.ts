/**
 * The address the app opens, and the one the browser returns to.
 *
 * Run: pnpm exec tsx --test src/lib/app/app-connect.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { prng } from "../testing/prng.ts";
import {
  appAddress,
  appKeyUse,
  connectPath,
  connectRequest,
} from "./app-connect.ts";

const secret = (letter: string) => letter.repeat(43);
const good = {
  port: "51234",
  state: secret("s"),
  challenge: secret("c"),
  name: "Desk",
};
const read = (changes: Partial<typeof good> = {}) =>
  connectRequest(new URLSearchParams({ ...good, ...changes }));

describe("connectRequest", () => {
  it("reads what the app sent", () => {
    assert.deepEqual(read(), { ...good, port: 51234 });
    assert.equal(read({ name: "  " })?.name, "My PC");
    assert.equal(read({ name: "x".repeat(99) })?.name.length, 40);
  });

  it("refuses an address the app didn't make", () => {
    for (const changes of [
      { port: "" },
      { port: "80" },
      { port: "65536" },
      { port: "5e4" },
      { port: "1234@evil.example" },
      { state: "short" },
      { challenge: `${secret("c")}=` },
    ]) {
      assert.equal(read(changes), undefined, JSON.stringify(changes));
    }
  });
});

it("a code only ever goes to this computer, whatever the address says", () => {
  const { int } = prng(37);
  const pieces = "0123456789@:/.?#%\\evil-_ ".split("");
  let accepted = 0;
  for (let run = 0; run < 20_000; run++) {
    const port = Array.from({ length: 1 + int(6) }, () =>
      // Mostly digits, so real ports come up too.
      int(8) ? `${int(10)}` : pieces[int(pieces.length)],
    ).join("");
    const request = read({ port });
    if (!request) continue;
    accepted++;
    const url = new URL(appAddress(request, { code: secret("k") }));
    assert.equal(url.protocol, "http:");
    assert.equal(url.hostname, "127.0.0.1");
    assert.equal(url.port, port);
    assert.equal(url.username + url.password, "");
    assert.equal(url.pathname, "/");
    assert.equal(url.searchParams.get("state"), good.state);
  }
  assert.ok(accepted > 1000);
});

it("signing in returns to the same request", () => {
  const request = read({ name: "Zoë & Co's PC (2) *~!" })!;
  const url = new URL(connectPath("/connect", request), "https://x.example");
  assert.deepEqual(connectRequest(url.searchParams), request);
});

it("says when an app key was last used", () => {
  assert.equal(appKeyUse({ lastUsedAt: null }), "Not used yet");
  // Built from local parts: shown in the reader's own timezone.
  const lastUsedAt = new Date(2026, 11, 19, 14, 5, 9).toISOString();
  assert.equal(
    appKeyUse({ lastUsedAt }, "en-US"),
    "Last used Dec 19, 2026, 2:05:09 PM",
  );
});
