/**
 * Client fetch for the player's achievements. Not cached: the companion app
 * writes them without this tab knowing, and only the Achievements page reads
 * them.
 */

import type { Achievements } from "#lib/definitions.js";

/** Null when the companion app has never uploaded any. */
export async function loadAchievements(): Promise<Achievements | null> {
  const res = await fetch("/api/achievements");
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = (await res.json()) as { achievements: Achievements | null };
  return body.achievements;
}
