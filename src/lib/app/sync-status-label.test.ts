/**
 * Run: pnpm exec tsx --test src/lib/app/sync-status-label.test.ts
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { syncStatusLabel } from "./sync-status-label.ts";

const view = { ready: true, dirty: false, error: null };

describe("syncStatusLabel", () => {
  it("is done only when synced", () => {
    assert.equal(syncStatusLabel({ ...view, status: "synced" }).done, true);
    for (const status of [
      "local",
      "loading",
      "dirty",
      "saving",
      "offline",
      "ask",
    ] as const) {
      assert.equal(syncStatusLabel({ ...view, status }).done, false, status);
    }
  });

  it("never claims synced before the account's copy has loaded", () => {
    const label = syncStatusLabel({ ...view, ready: false, status: "synced" });
    assert.equal(label.done, false);
    assert.equal(label.text, "Checking…");
  });

  it("says why a save failed, and that offline edits are kept", () => {
    const dirty = syncStatusLabel({
      ...view,
      status: "dirty",
      dirty: true,
      error: "Sync failed (500)",
    });
    assert.equal(dirty.detail, "Sync failed (500)");

    const offline = { ...view, status: "offline" as const };
    assert.match(
      syncStatusLabel({ ...offline, dirty: true }).detail,
      /safe on this device/,
    );
    assert.doesNotMatch(syncStatusLabel(offline).detail, /changes/);
  });
});
