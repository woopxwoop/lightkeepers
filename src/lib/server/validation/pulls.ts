/**
 * The body of `POST /api/pulls`: one UID and its pulls, as `parseUigfText`
 * returns them.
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

function requirePull(value: unknown): Pull {
  const pull = requireExactKeys(
    value,
    ["id", "banner", "itemId", "rank", "time"],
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
  if (!isUid(uid)) throw error(400, "Invalid UID.");
  if (!Array.isArray(pulls) || pulls.length === 0) {
    throw error(400, "Invalid pulls.");
  }
  return { account, uid, pulls: pulls.map(requirePull) };
}
