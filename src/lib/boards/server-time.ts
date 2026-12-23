import type { GameServer } from "#lib/boards/battle-chronicle.js";

/** Servers keep one offset all year. */
const UTC_OFFSET: Record<GameServer, string> = {
  os_usa: "-05:00",
  os_euro: "+01:00",
  os_asia: "+08:00",
  os_cht: "+08:00",
};

/** ISO time of a server's local `YYYY-MM-DDTHH:MM:SS`. */
export function serverTime(local: string, server: GameServer): string {
  return new Date(`${local}${UTC_OFFSET[server]}`).toISOString();
}
