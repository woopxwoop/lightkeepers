import type { SyncStatus } from "#lib/sync/synced-doc.js";

/** Wait for the first account read. A missing local copy can still exist online. */
export function needsRosterSetup(input: {
  hasSavedRoster: boolean;
  status: SyncStatus;
}): boolean {
  return (
    !input.hasSavedRoster &&
    (input.status === "local" || input.status === "synced")
  );
}
