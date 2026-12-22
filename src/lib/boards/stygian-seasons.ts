/**
 * When each Stygian Onslaught season ends, from the game's
 * `LeyLineChallengeExcelConfigData`. Add new seasons with each game version:
 * uploads skip a season missing here, and the companion sends it again later.
 */
import type { GameServer } from "#lib/boards/battle-chronicle.js";

/** Last day by season id. Seasons end at 10:00 server time. */
const LAST_DAY: Record<string, string> = {
  "5269001": "2025-08-06",
  "5269002": "2025-09-17",
  "5269003": "2025-10-29",
  "5269004": "2025-12-10",
  "5269005": "2026-01-21",
  "5269006": "2026-03-04",
  "5269007": "2026-04-15",
  "5269008": "2026-05-27",
  "5269009": "2026-07-08",
  "5269010": "2026-08-19",
  "5269011": "2026-09-30",
  "5269012": "2026-11-11",
  "5269013": "2026-12-23",
  "5269014": "2027-02-03",
};

/** Servers keep one offset all year. */
const UTC_OFFSET: Record<GameServer, string> = {
  os_usa: "-05:00",
  os_euro: "+01:00",
  os_asia: "+08:00",
  os_cht: "+08:00",
};

/** ISO time the season ends on that server, or undefined if it isn't known. */
export function stygianSeasonCloses(
  scheduleId: string,
  server: GameServer,
): string | undefined {
  const day = Object.hasOwn(LAST_DAY, scheduleId)
    ? LAST_DAY[scheduleId]
    : undefined;
  return day && new Date(`${day}T10:00:00${UTC_OFFSET[server]}`).toISOString();
}
