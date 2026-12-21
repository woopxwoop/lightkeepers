import assert from "node:assert/strict";
import { it } from "node:test";
import { syncKeyUse } from "./sync-key.ts";

it("says when a sync key was last used", () => {
  const createdAt = "2026-12-01T12:00:00.000Z";
  assert.equal(syncKeyUse({ createdAt, lastUsedAt: null }), "Not used yet");
  // Built from local parts: shown in the reader's own timezone.
  const lastUsedAt = new Date(2026, 11, 19, 14, 5, 9).toISOString();
  assert.equal(
    syncKeyUse({ createdAt, lastUsedAt }, "en-US"),
    "Last used Dec 19, 2026, 2:05:09 PM",
  );
});
