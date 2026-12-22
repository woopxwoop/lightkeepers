/** Browser access to the account's battle records (ADR-0034). */
import type { BattleChroniclePayload } from "#lib/boards/battle-chronicle.js";

/** Names the account the page shows, so another one is never written to. */
export async function importBattleRecords(
  account: string,
  refresh: BattleChroniclePayload,
): Promise<void> {
  const res = await fetch("/api/battle-records", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ account, refresh }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}
