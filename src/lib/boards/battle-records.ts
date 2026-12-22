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

export function charactersUsed(battle: BattleRecord): number[] {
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

/** Characters owned, and when that was read. Null for lists saved without it. */
export type OwnedList = { characters: number[]; readAt: string | null };

/**
 * The owned characters to store with a season (ADR-0036, rule 6): the last list
 * read before the season ended, whichever arrives first. A list that lacks a
 * character used can't be this account's for that season, so it never counts.
 */
export function ownedForSeason(input: {
  used: number[];
  closes: string;
  /** The account's characters at `readAt`, or null when they weren't read. */
  owned: number[] | null;
  readAt: string;
  stored: OwnedList | null;
}): OwnedList | null {
  const { used, closes, owned, readAt } = input;
  const covers = (list: number[]) => used.every((id) => list.includes(id));

  const stored =
    input.stored && covers(input.stored.characters) ? input.stored : null;
  const open = Date.parse(readAt) < Date.parse(closes);
  if (!open || !owned || !covers(owned)) return stored;
  const newer =
    stored?.readAt && Date.parse(stored.readAt) > Date.parse(readAt);
  return newer ? stored : { characters: owned, readAt };
}

/** `ownedForSeason` for an import. Theater has no usage rate, so no list. */
export function ownedForRecord(input: {
  battle: BattleRecord;
  /** The account's characters when it was refreshed. */
  owned: number[];
  refreshedAt: string;
  stored: OwnedList | null;
  /** Characters in this season's `user_battle_teams`. */
  usedInTeams?: number[];
}): OwnedList | null {
  const { battle, owned, refreshedAt, stored, usedInTeams = [] } = input;
  if (battle.mode === "theater") return null;
  return ownedForSeason({
    used: [...charactersUsed(battle), ...usedInTeams],
    closes: battle.record.closes,
    owned,
    readAt: refreshedAt,
    stored,
  });
}
