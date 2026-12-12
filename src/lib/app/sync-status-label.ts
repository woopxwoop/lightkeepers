/** What a synced document's state means to the player, for Settings. */

import type { SyncView } from "#lib/sync/synced-doc.js";

export type SyncStatusLabel = {
  text: string;
  detail: string;
  /** Shown with a check mark: nothing is waiting. */
  done: boolean;
};

export function syncStatusLabel(
  view: Pick<SyncView<unknown>, "ready" | "status" | "dirty" | "error">,
): SyncStatusLabel {
  if (!view.ready) return checking;
  switch (view.status) {
    case "synced":
      return {
        text: "Up to date",
        detail: "Saved to your account",
        done: true,
      };
    case "saving":
      return { text: "Saving…", detail: "Sending your changes", done: false };
    case "dirty":
      return {
        text: "Not synced",
        detail: view.error ?? "Some changes are only on this device",
        done: false,
      };
    case "offline":
      return {
        text: "Offline",
        detail: view.dirty
          ? "Couldn't reach the server. Your changes are safe on this device"
          : "Couldn't reach the server",
        done: false,
      };
    case "ask":
      return {
        text: "Needs your choice",
        detail: "This device and your account have different copies",
        done: false,
      };
    case "local":
      return {
        text: "This device only",
        detail: view.error ?? "Sign in to sync it",
        done: false,
      };
    case "loading":
      return checking;
  }
}

const checking: SyncStatusLabel = {
  text: "Checking…",
  detail: "Comparing with your account",
  done: false,
};
