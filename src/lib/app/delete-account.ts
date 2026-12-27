/**
 * Delete the signed-in account (Settings). The server removes the account and
 * everything synced to it; this browser's roster, goals and ignored
 * characters move to the guest slot so the site keeps working signed out.
 */
import { get } from "svelte/store";
import { goalsSync } from "#lib/app/goals-sync.js";
import { ignoredSync } from "#lib/app/ignored-sync.js";
import { rosterSync } from "#lib/app/roster-sync.js";
import { CONFIRMED_ACCOUNT_HEADER } from "#lib/account-header.js";
import { authClient } from "#lib/auth-client.js";

export type DeleteAccountResult =
  /** `notKept`: what this browser could not keep a copy of, in page words. */
  | { status: "deleted"; notKept: string[] }
  /** Better Auth wants a sign-in from the last day. Nothing was deleted. */
  | { status: "sign-in-again" }
  /** The reply was lost: it may or may not have been deleted. */
  | { status: "unknown" }
  | { status: "error" };

/** Waits between asking the server whether the account is still there. */
const RECHECK_MS = [0, 1500, 4000];

/** Account whose last deletion ended `unknown`: a retry checks it first. */
let unconfirmed: string | null = null;

/**
 * Whether the server says the account no longer exists. A missing session
 * isn't proof: another tab may just have signed out.
 */
async function confirmedDeleted(account: string): Promise<boolean> {
  try {
    const res = await fetch("/api/account-deleted", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ account }),
      signal: AbortSignal.timeout(10_000),
    });
    return res.ok && (await res.json()).deleted === true;
  } catch {
    return false;
  }
}

/** The deletion's reply was lost, so look for what it would have done. */
async function wasDeleted(account: string): Promise<boolean> {
  for (const wait of RECHECK_MS) {
    if (wait > 0) await new Promise((done) => setTimeout(done, wait));
    if (await confirmedDeleted(account)) return true;
  }
  return false;
}

/** Move this browser's copy to the guest slot and finish signing out. */
async function finish(account: string): Promise<DeleteAccountResult> {
  unconfirmed = null;
  // False when the guest slot can't be stored or still holds an unanswered
  // "which copy?" question: the account's copy then stays out of reach.
  const [rosterKept, goalsKept, ignoredKept] = await Promise.all([
    rosterSync().releaseToGuest(account),
    goalsSync().releaseToGuest(account),
    ignoredSync().releaseToGuest(account),
  ]);
  const notKept = [
    ...(rosterKept ? [] : ["characters"]),
    ...(goalsKept ? [] : ["planner goals"]),
    ...(ignoredKept ? [] : ["ignored characters"]),
  ];
  // The session is already gone. This tells this browser's other tabs. One of
  // them may have signed in as someone else since: leave that session alone.
  const now = await authClient.getSession().catch(() => null);
  const other = now?.data?.user.id;
  if (!other || other === account) await authClient.signOut().catch(() => {});
  return { status: "deleted", notKept };
}

export async function deleteAccount(
  account: string,
): Promise<DeleteAccountResult> {
  if (unconfirmed === account && (await confirmedDeleted(account))) {
    return finish(account);
  }

  const roster = rosterSync();
  const goals = goalsSync();
  const ignored = ignoredSync();
  // The browser keeps its copy, so make sure it has one first.
  await Promise.all([roster.refresh(), goals.refresh(), ignored.refresh()]);
  if (
    get(roster.view).status === "offline" ||
    get(goals.view).status === "offline" ||
    get(ignored.view).status === "offline"
  ) {
    return { status: unconfirmed === account ? "unknown" : "error" };
  }

  try {
    const { error } = await authClient.deleteUser({
      fetchOptions: { headers: { [CONFIRMED_ACCOUNT_HEADER]: account } },
    });
    if (error) {
      if (error.code === "SESSION_EXPIRED") return { status: "sign-in-again" };
      console.error("deleteAccount: refused", error);
      // A 5xx can come from the proxy, or after the rows were deleted.
      if (error.status < 500) return { status: "error" };
      return await settleLostReply(account);
    }
  } catch (err) {
    console.error("deleteAccount: network error", err);
    return await settleLostReply(account);
  }
  return finish(account);
}

async function settleLostReply(account: string): Promise<DeleteAccountResult> {
  if (await wasDeleted(account)) return finish(account);
  unconfirmed = account;
  return { status: "unknown" };
}
