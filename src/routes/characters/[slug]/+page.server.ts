import { error } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import {
  getCharacterKitResult,
  getTravelerElementKits,
} from "#lib/server/character-kit.js";
import { isPlaywrightE2e } from "#lib/server/e2e.js";
import { e2eCharacterKit } from "#lib/e2e/fixtures.js";
import { getCharacterSummary } from "#lib/server/character-summary.js";
import type { CharacterKit } from "#lib/types/character-kit.js";
import { simCharacterKey } from "#lib/utils.js";

/** null = no such character (404); a throw = CDN trouble, so 503 not 404. */
async function loadKit(slug: string) {
  if (isPlaywrightE2e()) {
    const kit = e2eCharacterKit(slug);
    return kit && { kit, channel: "live" as const };
  }
  try {
    return await getCharacterKitResult(slug);
  } catch (err) {
    console.error(`[characters] kit load failed for ${slug}:`, err);
    error(503, "Character data is temporarily unavailable");
  }
}

/** The page still works without Builds, so a failure only hides that tab's data. */
async function loadBuilds(kit: CharacterKit) {
  if (isPlaywrightE2e()) return { builds: null, buildsUnavailable: false };
  try {
    const builds = await getCharacterSummary(simCharacterKey(kit));
    return { builds, buildsUnavailable: false };
  } catch (err) {
    console.warn(`[characters] summary load failed for ${kit.name_id}:`, err);
    return { builds: null, buildsUnavailable: true };
  }
}

export const load: PageServerLoad = async ({ params }) => {
  const result = await loadKit(params.slug);
  if (!result) {
    error(404, `Character "${params.slug}" not found`);
  }

  const { kit, channel: kitChannel } = result;

  const [buildsResult, travelerKits] = await Promise.all([
    loadBuilds(kit),
    kit.is_traveler ? getTravelerElementKits(kit) : Promise.resolve({}),
  ]);

  return {
    kit,
    kitChannel,
    builds: buildsResult.builds,
    buildsUnavailable: buildsResult.buildsUnavailable,
    travelerKits,
    seo: {
      title: `${kit.name} — Lightkeepers`,
      description: kit.title
        ? `${kit.name} — ${kit.title}. Skills, passives, and constellations.`
        : `${kit.name} character kit — skills, passives, and constellations.`,
    },
  };
};
