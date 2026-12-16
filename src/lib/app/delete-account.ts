/**
 * Delete the signed-in account (Settings). The server removes the account and
 * everything synced to it; this browser's roster and goals move to the guest
 * slot so the site keeps working signed out.
 */
import { get } from "svelte/store";
import { goalsSync } from "#lib/app/goals-sync.js";
import { rosterSync } from "#lib/app/roster-sync.js";
import { CONFIRMED_ACCOUNT_HEADER } from "#lib/account-header.js";
import { authClient } from "#lib/auth-client.js";

export type DeleteAccountResult =
  /** `notKept`: what this browser could not keep a copy of, in page words. */
  | { status: "deleted"; notKept: string[] }
  /** Better Auth wants a sign-in from the last day. Nothing was deleted. */
  | { status: "sign-in-again" }
  | { status: "error" };

export async function deleteAccount(
  account: string,
): Promise<DeleteAccountResult> {
  const roster = rosterSync();
  const goals = goalsSync();
  // The browser keeps its copy, so make sure it has one first.
  await Promise.all([roster.refresh(), goals.refresh()]);
  if (
    get(roster.view).status === "offline" ||
    get(goals.view).status === "offline"
  ) {
    return { status: "error" };
  }

  try {
    const { error } = await authClient.deleteUser({
      fetchOptions: { headers: { [CONFIRMED_ACCOUNT_HEADER]: account } },
    });
    if (error) {
      if (error.code === "SESSION_EXPIRED") return { status: "sign-in-again" };
      console.error("deleteAccount: refused", error);
      return { status: "error" };
    }
  } catch (err) {
    console.error("deleteAccount: network error", err);
    return { status: "error" };
  }

  // False when the guest slot can't be stored or still holds an unanswered
  // "which copy?" question: the account's copy then stays out of reach.
  const [rosterKept, goalsKept] = await Promise.all([
    roster.releaseToGuest(account),
    goals.releaseToGuest(account),
  ]);
  const notKept = [
    ...(rosterKept ? [] : ["characters"]),
    ...(goalsKept ? [] : ["planner goals"]),
  ];
  // The session is already gone. This tells this browser's other tabs.
  await authClient.signOut().catch(() => {});
  return { status: "deleted", notKept };
}
