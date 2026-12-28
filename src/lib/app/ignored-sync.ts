/**
 * The ignored-characters document for this tab (ADR-0042): the one entry point
 * for the Build Audit's ignored list. The root layout calls `setAccount`,
 * `refresh` and `forgetOthers`; the audit page reads it through `useIgnored()`.
 *
 * Unlike the roster and goals it has no Save button, so what a read leaves
 * unsent is sent right away, and a signed-out account's copy is removed.
 */

import { get } from "svelte/store";
import { ignoredDocSpec, type IgnoredDoc } from "#lib/sync/ignored-doc.js";
import { browserSlotStorage, memorySlotStorage } from "#lib/sync/storage.js";
import {
  createSyncedDoc,
  type SyncedDoc,
  type SyncView,
} from "#lib/sync/synced-doc.js";
import { fetchTransport, type SyncTransport } from "#lib/sync/transport.js";

/** SSR renders the loading state; it never reads or sends. */
const offlineTransport: SyncTransport = {
  read: async () => ({ status: "error", message: "unavailable" }),
  write: async () => ({ status: "error", message: "unavailable" }),
};

/** Unsent, and not because sending just failed: that waits for a retry. */
function owed(view: SyncView<unknown>): boolean {
  return (
    view.account !== null && view.status === "dirty" && view.error === null
  );
}

/**
 * Send whatever a read left unsent: a guest's list added at sign-in, or a
 * change whose save failed earlier. Only this tab's own reads count: another
 * tab's change is that tab's to send, and sending it twice could bring it back
 * after a quick undo. Returns an unsubscribe function.
 */
export function sendUnsent<T>(sync: SyncedDoc<T>): () => void {
  let reading = false;
  return sync.view.subscribe((view) => {
    if (view.status !== "loading" || reading) return;
    reading = true;
    // Once the read, and any save it queued, is over.
    void sync.idle().then(() => {
      reading = false;
      const now = get(sync.view);
      if (owed(now)) void sync.commit(now.data);
    });
  });
}

/** Try once more to send unsent changes. False when some are still unsent. */
export async function flushUnsent<T>(
  sync: SyncedDoc<T>,
  timeoutMs = 5000,
): Promise<boolean> {
  const { account, dirty, data } = get(sync.view);
  if (account === null || !dirty) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    sync.commit(data),
    new Promise((done) => (timer = setTimeout(done, timeoutMs))),
  ]);
  clearTimeout(timer);
  const now = get(sync.view);
  return now.account !== account || !now.dirty;
}

let instance: SyncedDoc<IgnoredDoc> | null = null;

/** This tab's ignored list. Server renders get a fresh, inert one. */
export function ignoredSync(): SyncedDoc<IgnoredDoc> {
  if (typeof window === "undefined") {
    return createSyncedDoc(ignoredDocSpec, {
      storage: memorySlotStorage(),
      transport: offlineTransport,
    });
  }
  if (!instance) {
    instance = createSyncedDoc(ignoredDocSpec, {
      storage: browserSlotStorage(),
      transport: fetchTransport(ignoredDocSpec.endpoint, ignoredDocSpec.field),
    });
    sendUnsent(instance);
  }
  return instance;
}
