/**
 * Gathers one refresh from the responses the Battle Chronicle page loads, in
 * whatever order they arrive. `refresh-battle-chronicle.ts` feeds it.
 */
import {
  battleChronicleImportPayload,
  battleChronicleModes,
  chronicleRequestAccount,
  decodeObservedBattleChronicle,
  decodeOwnedCharacters,
  decodeOwnedCount,
} from "#lib/boards/battle-chronicle.js";

type Decoded = NonNullable<ReturnType<typeof decodeObservedBattleChronicle>>;
type Mode = Decoded["mode"];

/** What a response added. `restarted`: it was for another game account. */
export type Collected = { restarted: boolean; read?: Mode | "characters" };

export function battleChronicleCollector() {
  let account: ReturnType<typeof chronicleRequestAccount>;
  let owned: number[] | undefined;
  let ownedCount: number | undefined;
  let abyssCycles: Partial<
    Record<"1" | "2", Extract<Decoded, { mode: "abyss" }>["seasons"]>
  > = {};
  const records = new Map<Mode, Decoded>();

  // The page can show a filtered list, so only a full one counts.
  const hasCharacters = () => !!owned && owned.length === ownedCount;
  const missing = () => battleChronicleModes.filter((m) => !records.has(m));
  const isComplete = () => hasCharacters() && missing().length === 0;

  function addMode(decoded: Decoded, url: URL): Mode | undefined {
    if (records.has(decoded.mode)) return;
    if (decoded.mode === "abyss") {
      // The page loads the current and previous cycles separately.
      const cycle = url.searchParams.get("schedule_type");
      if (cycle !== "1" && cycle !== "2") return;
      abyssCycles[cycle] = decoded.seasons;
      const { 1: current, 2: previous } = abyssCycles;
      if (!current || !previous) return;
      decoded = { mode: "abyss", seasons: [...current, ...previous] };
    }
    records.set(decoded.mode, decoded);
    return decoded.mode;
  }

  return {
    has: (mode: Mode) => records.has(mode),
    hasCharacters,
    missing,
    isComplete,

    /** Nothing changes once the refresh is complete. */
    add(response: {
      url: string;
      /** The request's own body, for a POST. */
      request: string | null;
      payload: unknown;
    }): Collected {
      const { payload } = response;
      const url = new URL(response.url);
      const source = chronicleRequestAccount(response.url, response.request);
      const decoded = decodeObservedBattleChronicle(payload);
      const list = url.pathname.endsWith("/api/character/list")
        ? decodeOwnedCharacters(payload)
        : undefined;
      const count = url.pathname.endsWith("/api/index")
        ? decodeOwnedCount(payload)
        : undefined;
      if (!source || isComplete() || !(decoded || list || count)) {
        return { restarted: false };
      }

      const changed =
        account?.uid !== source.uid || account.server !== source.server;
      const restarted = changed && account !== undefined;
      if (changed) {
        account = source;
        records.clear();
        abyssCycles = {};
        owned = ownedCount = undefined;
      }

      if (decoded) return { restarted, read: addMode(decoded, url) };
      if (hasCharacters()) return { restarted };
      owned = list ?? owned;
      ownedCount = count ?? ownedCount;
      return { restarted, read: hasCharacters() ? "characters" : undefined };
    },

    /** The refresh file. Throws unless it is complete. */
    result(refreshedAt: Date) {
      return battleChronicleImportPayload({
        server: account?.server,
        refreshedAt: refreshedAt.toISOString(),
        ownedCharacterIds: hasCharacters() ? owned : undefined,
        ...Object.fromEntries(records),
      });
    },
  };
}
