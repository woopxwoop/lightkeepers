/**
 * Stored battle records (ADR-0034): one per game server, mode and season.
 */
import type {
  BattleChroniclePayload,
  battleChronicleModes,
} from "#lib/boards/battle-chronicle.js";

export type BattleMode = (typeof battleChronicleModes)[number];

type Season<M extends BattleMode> =
  BattleChroniclePayload[M]["seasons"][number];
type Stored<M extends BattleMode> = {
  server: BattleChroniclePayload["server"];
  mode: M;
  scheduleId: string;
  record: Omit<Season<M>, "scheduleId">;
};
export type BattleRecord =
  Stored<"abyss"> | Stored<"theater"> | Stored<"stygian">;

export function battleRecordKey(record: {
  server: string;
  mode: string;
  scheduleId: string;
}): string {
  return `${record.server}:${record.mode}:${record.scheduleId}`;
}

/** Split an import into season records. Throws when a season repeats. */
export function battleRecords(payload: BattleChroniclePayload): BattleRecord[] {
  const { server, abyss, theater, stygian } = payload;
  const records: BattleRecord[] = [
    ...abyss.seasons.map(({ scheduleId, ...record }) => ({
      server,
      mode: "abyss" as const,
      scheduleId,
      record,
    })),
    ...theater.seasons.map(({ scheduleId, ...record }) => ({
      server,
      mode: "theater" as const,
      scheduleId,
      record,
    })),
    ...stygian.seasons.map(({ scheduleId, ...record }) => ({
      server,
      mode: "stygian" as const,
      scheduleId,
      record,
    })),
  ];
  if (new Set(records.map(battleRecordKey)).size !== records.length) {
    throw new Error("A season appears twice.");
  }
  return records;
}

function charactersUsed(battle: BattleRecord): number[] {
  switch (battle.mode) {
    case "abyss":
      return battle.record.floors.flatMap((floor) =>
        floor.chambers.flatMap((chamber) =>
          chamber.halves.flatMap((half) => half.team),
        ),
      );
    case "theater":
      return battle.record.fights.flatMap((fight) => fight.team);
    case "stygian":
      return battle.record.bosses.flatMap((boss) => boss.team);
  }
}

const OWNED_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The owned characters to store with a record (ADR-0034, rule 3): the current
 * roster while the season is open or up to 7 days after, else what an earlier
 * import stored. Null when that lacks a character the record used, because it
 * is then out of date or from another game account.
 */
export function ownedForRecord(input: {
  battle: BattleRecord;
  /** Game ids owned in the saved roster now. */
  roster: number[];
  /** When the season closes; null when unknown. */
  closes: string | null;
  stored: number[] | null;
  now: number;
}): number[] | null {
  const { battle, roster, closes, stored, now } = input;
  if (battle.mode === "theater") return null;
  const used = charactersUsed(battle);
  const covers = (owned: number[]) => used.every((id) => owned.includes(id));

  const recent =
    closes !== null && now <= new Date(closes).getTime() + OWNED_GRACE_MS;
  if (recent && covers(roster)) return roster;
  return stored && covers(stored) ? stored : null;
}
