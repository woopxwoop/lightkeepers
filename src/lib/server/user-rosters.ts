/**
 * `user_rosters` extra JSONB slices (`weapons`, `artifacts`).
 * Fallback for missing columns is temporary and may be removed once all target
 * deployments include the migration and generated types are synchronized
 * (`pnpm update-types`). Until then, payloads stay asserted at the call site.
 */

import { serverDb } from "#lib/server/supabaseServer.js";
import type { InventoryArtifact, InventoryWeapon } from "#lib/definitions.js";
import type { RosterEntry } from "#lib/server/validation/roster.js";
import type { AccountDocWrite, BaseRev } from "#lib/server/account-doc.js";
import { writeImportOnce } from "#lib/server/import-once.js";
import { isTravelerNameId } from "#lib/roster/traveler-elements.js";
import { writeRosterPreservingElements } from "#lib/server/roster-write.js";
import { rosterDoc } from "#lib/server/account-doc-tables.js";

export type RosterWriteRow = {
  user_id: string;
  roster: RosterEntry[];
  weapons?: InventoryWeapon[] | null;
  artifacts?: InventoryArtifact[] | null;
  /** The import the gear came with, so a repeat is recognised. */
  attachId?: string;
};

function isMissingInventoryColumn(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { code?: unknown; message?: unknown };
  const code = typeof rec.code === "string" ? rec.code : "";
  const message = typeof rec.message === "string" ? rec.message : "";
  return (
    code === "42703" ||
    code === "PGRST204" ||
    /column ['"]?(weapons|artifacts)['"]? does not exist/i.test(message) ||
    /Could not find the ['"]?(weapons|artifacts)['"]? column/i.test(message)
  );
}

type RosterQuery = {
  select: (columns: string) => {
    eq: (
      column: string,
      value: string,
    ) => {
      maybeSingle: () => Promise<{
        data: Record<string, unknown> | null;
        error: unknown;
      }>;
    };
  };
};

function rosterTable(): RosterQuery {
  return serverDb.from("user_rosters") as unknown as RosterQuery;
}

export type WriteUserRosterResult = AccountDocWrite & {
  inventoryOmitted?: boolean;
  storedRoster?: RosterEntry[];
  /** The date of the import that was sent. */
  savedAt?: string;
  /** This import was saved before, and other weapons replaced its own since. */
  weaponsReplaced?: boolean;
};

/**
 * Write the roster under the `baseRev` rule (`#lib/server/account-doc.js`).
 * Inventory slices are included only when provided. If those columns are
 * missing, the same conditional write is retried with the roster only.
 */
export async function writeUserRoster(
  row: RosterWriteRow,
  baseRev: BaseRev,
  travelerElements: boolean,
): Promise<WriteUserRosterResult> {
  const gear: Record<string, unknown> = {};
  if (row.weapons !== undefined) gear.weapons = row.weapons;
  if (row.artifacts !== undefined) gear.artifacts = row.artifacts;

  const mayHaveLostElements = row.roster.some(
    ({ name_id, progress }) =>
      isTravelerNameId(name_id) && progress != null && !progress.element,
  );
  const write = (payload: Record<string, unknown>) =>
    travelerElements && !mayHaveLostElements
      ? rosterDoc.write(row.user_id, payload, baseRev)
      : writeRosterPreservingElements(
          rosterDoc,
          row.user_id,
          row.roster,
          payload,
          baseRev,
          travelerElements,
        );
  const { attachId } = row;
  let first: WriteUserRosterResult =
    attachId !== undefined && baseRev !== undefined
      ? await writeImportOnce(
          rosterDoc,
          {
            userId: row.user_id,
            id: attachId,
            baseRev,
            columns: { roster: row.roster },
            gear,
          },
          write,
        )
      : await write({ roster: row.roster, ...gear });
  // No `saved_imports` yet: a repeat can't be recognised, but gear still saves.
  if (first.status === "error" && isMissingInventoryColumn(first.error))
    first = await write({ roster: row.roster, ...gear });
  if (
    first.status === "error" &&
    (row.weapons !== undefined || row.artifacts !== undefined) &&
    isMissingInventoryColumn(first.error)
  ) {
    console.warn(
      "POST /api/roster: weapons/artifacts columns missing; saving roster only",
    );
    const retry = await write({ roster: row.roster });
    return { ...retry, inventoryOmitted: true };
  }
  return first;
}

export async function selectUserRosterColumn(
  userId: string,
  column: "weapons" | "artifacts",
): Promise<{ data: unknown; error: unknown }> {
  const { data, error } = await rosterTable()
    .select(column)
    .eq("user_id", userId)
    .maybeSingle();
  if (error && isMissingInventoryColumn(error)) {
    console.warn(
      `GET /api/roster/${column}: column missing; returning empty slice`,
      error,
    );
    return { data: null, error: null };
  }
  return { data: data?.[column] ?? null, error };
}
