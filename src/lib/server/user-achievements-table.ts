/** `user_achievements` bound to the service-role client. */

import { serverDb } from "#lib/server/supabaseServer.js";
import {
  achievementsTable,
  type AchievementsDb,
} from "#lib/server/user-achievements.js";

export const userAchievements = achievementsTable(
  serverDb as unknown as AchievementsDb,
);
