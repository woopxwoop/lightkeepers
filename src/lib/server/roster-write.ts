import type { AccountDocWrite, BaseRev } from "#lib/server/account-doc.js";
import type { accountDocTable } from "#lib/server/account-doc.js";
import type { RosterEntry } from "#lib/server/validation/roster.js";
import { parseRosterDoc } from "#lib/sync/roster-doc.js";

export async function writeRosterPreservingElements(
  table: Pick<ReturnType<typeof accountDocTable>, "read" | "write">,
  userId: string,
  roster: RosterEntry[],
  columns: Record<string, unknown>,
  baseRev: BaseRev,
  travelerElements = false,
): Promise<AccountDocWrite & { storedRoster?: RosterEntry[] }> {
  if (baseRev === null) return table.write(userId, columns, baseRev);
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await table.read(userId, "roster");
    if (current.error) return { status: "error", error: current.error };
    if (baseRev !== undefined && current.rev !== baseRev) {
      return { status: "conflict" };
    }
    const seen = new Map(roster.map((entry) => [entry.name_id, entry]));
    let storedDiffers = false;
    for (const saved of parseRosterDoc(current.data)) {
      const progress = saved.progress;
      if (!progress?.element) continue;
      const incoming = seen.get(saved.name_id);
      if (incoming?.progress?.element) continue;
      // Current clients can clear progress intentionally. A non-null entry
      // without an element can still come from an old tab's shared storage.
      if (travelerElements && !incoming?.progress) continue;
      seen.set(saved.name_id, {
        name_id: saved.name_id,
        isOwned: incoming?.isOwned ?? false,
        progress: {
          ...(incoming?.progress ?? progress),
          constellation: progress.constellation,
          talents: progress.talents,
          element: progress.element,
          ...(progress.otherElements
            ? { otherElements: progress.otherElements }
            : {}),
        },
      });
      storedDiffers = true;
    }
    const result = await table.write(
      userId,
      storedDiffers ? { ...columns, roster: [...seen.values()] } : columns,
      current.rev,
    );
    if (result.status !== "conflict" || baseRev !== undefined) {
      return {
        ...result,
        ...(storedDiffers ? { storedRoster: [...seen.values()] } : {}),
      };
    }
  }
  return {
    status: "error",
    error: new Error("Roster write kept conflicting"),
  };
}
