/**
 * Pull history from a file or the companion app. Both send one UID at a time.
 *
 * Every field is matched against a strict pattern and unknown fields are
 * refused, so a wish URL or its key can't get through in any of them. Messages
 * never repeat what was sent.
 */
import { error } from "@sveltejs/kit";
import { isMadeUpId, isMadeUpIdOf } from "#lib/pulls/made-up-id.js";
import {
  isBanner,
  isItemId,
  isPullId,
  isPullTime,
  type Pull,
  type PullBatch,
} from "#lib/pulls/pull.js";
import { isUid } from "#lib/pulls/uid.js";
import { requireExactKeys } from "#lib/server/validation/core.js";

const INVALID_PULL = "Invalid pull.";
const PULL_FIELDS = ["id", "banner", "itemId", "rank", "time"];
const APP_PULL_FIELDS = [...PULL_FIELDS, "uid"];

function requirePull(value: unknown, appUid?: string): Pull {
  const pull = requireExactKeys(
    value,
    appUid === undefined ? PULL_FIELDS : APP_PULL_FIELDS,
    INVALID_PULL,
  );
  const { id, banner, itemId, rank, time } = pull;
  if (
    !isPullId(id) ||
    !isBanner(banner) ||
    !(itemId === "" || isItemId(itemId)) ||
    !(rank === 3 || rank === 4 || rank === 5) ||
    !isPullTime(time)
  ) {
    throw error(400, INVALID_PULL);
  }
  // The app has the game's original ID and UID on every record.
  if (appUid !== undefined && (pull.uid !== appUid || id.length !== 19)) {
    throw error(400, INVALID_PULL);
  }
  // Pulls from a file without IDs have ones made from their time.
  if (isMadeUpId(id) && !isMadeUpIdOf(id, { banner, time })) {
    throw error(400, INVALID_PULL);
  }
  return { id, banner, itemId, rank, time };
}

/** The body of `DELETE /api/pulls`: which game account's pulls to remove. */
export function requirePullRemoval(body: unknown): {
  account: unknown;
  uid: string;
} {
  const { account, uid } = requireExactKeys(
    body,
    ["account", "uid"],
    "Invalid request.",
  );
  // Not `isUid`: anything the table holds must be removable.
  if (typeof uid !== "string" || uid.length > 10) {
    throw error(400, "Invalid UID.");
  }
  return { account, uid };
}

export function requirePullUpload(
  body: unknown,
): PullBatch & { account: unknown } {
  const { account, uid, pulls } = requireExactKeys(
    body,
    ["account", "uid", "pulls"],
    "Invalid pulls.",
  );
  return { account, ...requireBatch(uid, pulls, "file") };
}

/** The app key alone identifies the Lightkeepers account. */
export function requireSyncedPulls(body: unknown): PullBatch {
  const { uid, pulls } = requireExactKeys(
    body,
    ["uid", "pulls"],
    "Invalid pulls.",
  );
  return requireBatch(uid, pulls, "app");
}

function requireBatch(
  uid: unknown,
  pulls: unknown,
  source: "app" | "file",
): PullBatch {
  if (!isUid(uid)) throw error(400, "Invalid UID.");
  if (!Array.isArray(pulls) || pulls.length === 0) {
    throw error(400, "Invalid pulls.");
  }
  const appUid = source === "app" ? uid : undefined;
  return { uid, pulls: pulls.map((pull) => requirePull(pull, appUid)) };
}
