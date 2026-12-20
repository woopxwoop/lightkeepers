import assert from "node:assert/strict";
import { it } from "node:test";
import { syncKeyUse } from "./sync-key.ts";

it("says when a sync key was last used", () => {
  const createdAt = "2026-12-01T12:00:00.000Z";
  assert.equal(syncKeyUse({ createdAt, lastUsedAt: null }), "Not used yet");
  assert.equal(
    syncKeyUse({ createdAt, lastUsedAt: "2026-12-19T12:00:00.000Z" }, "en-US"),
    "Last used Dec 19, 2026",
  );
});
