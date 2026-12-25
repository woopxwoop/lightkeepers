import type { Enemy, StygianSchedule } from "#lib/definitions.js";
import type { Tables } from "#lib/types/database.types.js";
import type { StygianLevelRecord } from "#lib/types/schedules.js";

type ScheduleRow = Tables<"lunaris_stygian_versions">;
type LiveEnemy = Enemy & { hasClears: boolean };
export type LiveStygian = {
  scheduleId: number;
  challengeName: string | null;
  openTime: string;
  closeTime: string;
  enemies: { top: LiveEnemy; middle: LiveEnemy; bottom: LiveEnemy };
};

// Schedule timestamps have no zone. Send explicit UTC dates to the browser.
function utc(value: string): string {
  const iso = value.replace(" ", "T");
  return new Date(
    /(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : iso + "Z",
  ).toISOString();
}

export function liveStygianSchedule(
  row: ScheduleRow | null,
  measured: StygianSchedule,
  version: number,
  now: number,
): LiveStygian | null {
  if (!row || !measured?.openTime) throw new Error("Missing Stygian schedule");
  const openTime = utc(row.open_time);
  const closeTime = utc(row.close_time);
  if (closeTime <= openTime) throw new Error("Invalid Stygian dates");
  if (
    row.ys_stygian_version === version ||
    row.schedule_id === measured.scheduleId ||
    openTime <= utc(measured.openTime) ||
    now < Date.parse(openTime) ||
    now >= Date.parse(closeTime)
  )
    return null;
  const levels = row.levels as unknown as StygianLevelRecord[];
  const bosses = Array.isArray(levels) && levels[4]?.levelConfigs;
  if (
    !Number.isSafeInteger(row.schedule_id) ||
    row.schedule_id <= 0 ||
    !Array.isArray(bosses) ||
    bosses.length < 3
  )
    throw new Error("Invalid Fearless schedule");
  const enemies = bosses.slice(0, 3).map((boss): LiveEnemy => {
    if (
      !Number.isSafeInteger(boss?.id) ||
      boss.id <= 0 ||
      !boss.enLevelName?.trim() ||
      !boss.specialMonsterIcon?.trim()
    )
      throw new Error("Invalid Fearless boss");
    return {
      id: boss.id,
      enemy_name: boss.enLevelName,
      asset: boss.specialMonsterIcon,
      icon_path: null,
      description: boss.description ?? null,
      created_at: row.created_at,
      hasClears: false,
    };
  });
  if (new Set(enemies.map((e) => e.id)).size !== 3)
    throw new Error("Duplicate Fearless boss");
  return {
    scheduleId: row.schedule_id,
    challengeName: row.challenge_name,
    openTime,
    closeTime,
    enemies: { top: enemies[0]!, middle: enemies[1]!, bottom: enemies[2]! },
  };
}

export function usableClearTeam(ids: readonly string[]): boolean {
  return (
    ids.length === 4 &&
    new Set(
      ids.map((id) => (/^Player(Boy|Girl)(-|$)/.test(id) ? "PlayerBoy" : id)),
    ).size === 4
  );
}

export function liveFieldMessage(hasClears: boolean, status?: string): string {
  if (!hasClears) return "No clears yet";
  return status === "loading" || status === "error"
    ? ""
    : "No matching team available";
}
