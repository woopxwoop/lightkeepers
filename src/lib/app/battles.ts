/** Client loader for the player's saved battles (`/api/battles`). */
import type { Battles } from "#lib/boards/battle-summary.js";

/** The battles of `account`. Refuses another account's. */
export async function loadBattles(account: string): Promise<Battles> {
  const res = await fetch("/api/battles");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as Battles & { account: string };
  if (body.account !== account) throw new Error("The sign-in changed");
  return body;
}
