/**
 * Stand-in IDs for pulls whose file has none, such as paimon.moe's. An ID is
 * the pull's second, its place among the banner's pulls in that second, and
 * the banner. It has 18 digits and the game's have 19, so they can't be
 * confused, and it says where the pull goes between those with a real ID.
 */
import type { Pull, WishBanner } from "#lib/pulls/pull.js";

function madeUpId(time: string, banner: WishBanner, place: number): string {
  const second = Date.parse(`${time.replace(" ", "T")}Z`) / 1000;
  return `${second}${String(place).padStart(5, "0")}${banner}`;
}

/** Only tells the two kinds apart. `isMadeUpIdOf` checks the ID itself. */
export function isMadeUpId(id: string): boolean {
  return id.length === 18;
}

export function placeOf(id: string): number {
  return Number(id.slice(10, 15));
}

export function isMadeUpIdOf(
  id: string,
  { time, banner }: Pick<Pull, "time" | "banner">,
): boolean {
  return isMadeUpId(id) && id === madeUpId(time, banner, placeOf(id));
}

export function atPlace(pull: Pull, place: number): Pull {
  return { ...pull, id: madeUpId(pull.time, pull.banner, place) };
}

/**
 * One request holds this many. It can't be split, because its pieces couldn't
 * be joined for certain, and no account comes near it.
 */
export const MAX_PULLS_WITHOUT_IDS = 50_000;

/** Replace every ID. The pulls must come oldest first. */
export function withMadeUpIds(pulls: readonly Pull[]): Pull[] {
  const places = new Map<string, number>();
  return pulls.map((pull) => {
    const second = `${pull.banner} ${pull.time}`;
    const place = places.get(second) ?? 0;
    places.set(second, place + 1);
    return atPlace(pull, place);
  });
}

/** The second an ID stands for, as `Pull.time` writes it. */
export function secondOf(id: string): string {
  return new Date(Number(id.slice(0, 10)) * 1000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
}
