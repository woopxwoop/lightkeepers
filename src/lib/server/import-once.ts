/**
 * An import may reach the server more than once: its reply was lost, two tabs
 * hold it, or browser storage couldn't note that it was sent. A repeat must not
 * replace weapons, artifacts or materials saved since the first time.
 *
 * Every import has an id (`attachId`, made by the sync engine). The roster row
 * keeps the last few it took. A repeat still writes its roster, under the same
 * `baseRev` rule as any save, but leaves the gear alone.
 *
 * No `$env` imports: the route passes `rosterDoc`, tests pass a fake table.
 */
import { isDeepStrictEqual } from "node:util";
import {
  nextRev,
  type accountDocTable,
  type AccountDocWrite,
  type BaseRev,
} from "#lib/server/account-doc.js";

/** `at`: after the revision it replaced, never after the one it made. */
type SavedImport = { id: string; at: string };

const COLUMN = "saved_imports";
/** More than one browser can hold unsent. */
const KEPT = 20;

function savedImports(raw: unknown): SavedImport[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is SavedImport =>
      typeof entry?.id === "string" && typeof entry.at === "string",
  );
}

export async function writeImportOnce<W extends AccountDocWrite>(
  table: Pick<ReturnType<typeof accountDocTable>, "read">,
  input: {
    userId: string;
    id: string;
    baseRev: Exclude<BaseRev, undefined>;
    columns: Record<string, unknown>;
    gear: Record<string, unknown>;
    /** Tests fix the clock. */
    now?: () => number;
  },
  write: (columns: Record<string, unknown>) => Promise<W>,
): Promise<
  | (W & {
      /** The import's date, the same however often it is sent. */
      savedAt: string;
      /** A repeat, and the saved weapons are no longer this import's. */
      weaponsReplaced?: boolean;
    })
  | AccountDocWrite
> {
  const { userId, id, baseRev, columns, gear, now = Date.now } = input;
  const current = await table.read(userId, COLUMN);
  if (current.error) return { status: "error", error: current.error };
  // The list belongs to that revision. The write below fails if it moves.
  if (current.rev !== baseRev) return { status: "conflict" };

  const known = savedImports(current.data);
  const first = known.find((entry) => entry.id === id);
  if (first) {
    const saved = await table.read(userId, "weapons");
    const sent: unknown = JSON.parse(JSON.stringify(gear.weapons ?? null));
    return {
      ...(await write(columns)),
      savedAt: first.at,
      weaponsReplaced: !!saved.error || !isDeepStrictEqual(saved.data, sent),
    };
  }

  const at = nextRev(baseRev, now());
  const result = await write({
    ...columns,
    ...gear,
    [COLUMN]: [...known, { id, at }].slice(-KEPT),
  });
  return { ...result, savedAt: at };
}
