/** Settings' access to the account's sync key (`/api/sync/key`, ADR-0028). */

export type SyncKeyInfo = { createdAt: string; lastUsedAt: string | null };

async function request<T>(init?: RequestInit): Promise<T> {
  const res = await fetch("/api/sync/key", {
    ...init,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Names the account the page shows, so another one is never changed. */
function change(method: "POST" | "DELETE", account: string): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ account }),
  };
}

export async function loadSyncKeyInfo(): Promise<SyncKeyInfo | null> {
  return (await request<{ info: SyncKeyInfo | null }>()).info;
}

/** The key itself is only in this response. */
export function createSyncKey(
  account: string,
): Promise<{ key: string; info: SyncKeyInfo }> {
  return request(change("POST", account));
}

export async function revokeSyncKey(account: string): Promise<void> {
  await request(change("DELETE", account));
}

/** "Not used yet", or when a companion app last sent something. */
export function syncKeyUse(info: SyncKeyInfo, locale?: string): string {
  if (!info.lastUsedAt) return "Not used yet";
  const time = new Date(info.lastUsedAt).toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
  return `Last used ${time}`;
}
