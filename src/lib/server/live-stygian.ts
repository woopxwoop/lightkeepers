import { serverDb } from "#lib/server/supabaseServer.js";
import type { StygianSchedule } from "#lib/definitions.js";
import {
  liveStygianSchedule,
  usableClearTeam,
  type LiveStygian,
} from "#lib/boards/live-stygian.js";

// This must work before the roster RPC is deployed. Check actual team membership,
// not the video's display names. Stop on the first usable team, even on later pages.
async function hasClears(
  enemyId: number,
  signal: AbortSignal,
): Promise<boolean> {
  const size = 50;
  for (let start = 0; ; start += size) {
    const { data, error } = await serverDb
      .from("stygian_team_clear_videos")
      .select("teams(team_characters(characters(name_id)))")
      .eq("enemy_id", enemyId)
      .eq("difficulty", "Fearless")
      .not("cost", "is", null)
      .not("time_s", "is", null)
      .order("clear_key")
      .range(start, start + size - 1)
      .abortSignal(signal);
    if (error) throw error;
    if (
      data.some((row) =>
        usableClearTeam(
          row.teams.team_characters.map((member) => member.characters.name_id),
        ),
      )
    )
      return true;
    if (data.length < size) return false;
  }
}

/** Which of these bosses anyone has a usable clear for. Null when unknown. */
export async function loadClearedBosses(
  enemyIds: number[],
): Promise<number[] | null> {
  try {
    const signal = AbortSignal.timeout(10000);
    const cleared = await Promise.all(
      enemyIds.map((id) => hasClears(id, signal)),
    );
    return enemyIds.filter((_, i) => cleared[i]);
  } catch (error) {
    console.error("static Stygian clear availability failed", error);
    return null;
  }
}

export async function loadLiveStygian(
  measured: StygianSchedule,
  version: number,
): Promise<LiveStygian | null> {
  try {
    const signal = AbortSignal.timeout(10000);
    const now = Date.now();
    const timestamp = new Date(now)
      .toISOString()
      .slice(0, 19)
      .replace("T", " ");
    const { data, error } = await serverDb
      .from("lunaris_stygian_versions")
      .select("*")
      .lte("open_time", timestamp)
      .gt("close_time", timestamp)
      .order("open_time", { ascending: false })
      .limit(1)
      .abortSignal(signal)
      .maybeSingle();
    if (error) throw error;
    const live = liveStygianSchedule(data, measured, version, now);
    if (live)
      await Promise.all(
        Object.values(live.enemies).map(async (enemy) => {
          enemy.hasClears = await hasClears(enemy.id, signal);
        }),
      );
    return live;
  } catch (error) {
    console.error("static live Stygian schedule failed", error);
    return null;
  }
}
