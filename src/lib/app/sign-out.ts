/**
 * Sign out, from any button. The account's ignored list leaves this browser
 * (ADR-0042), so unsent changes to it are sent first, or the player is asked.
 */

import { get } from "svelte/store";
import { flushUnsent, ignoredSync } from "#lib/app/ignored-sync.js";
import { authClient } from "#lib/auth-client.js";

export async function signOut(): Promise<void> {
  const ignored = ignoredSync();
  const { account } = get(ignored.view);
  if (
    !(await flushUnsent(ignored)) &&
    !confirm(
      "Your latest ignored characters aren’t saved to your account. Sign out anyway?",
    )
  ) {
    return;
  }
  const { error } = await authClient.signOut();
  if (error || account === null) return;
  await ignored.discard(account);
}
