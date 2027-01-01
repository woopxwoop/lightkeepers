/** What the site sends (`docs/sync-characters.md` there). It picks and words everything. */

export const TABS = ["You", "Builds", "Teams & usage", "Kit"] as const;
export type Tab = (typeof TABS)[number];

export const ELEMENTS = ["Pyro", "Hydro", "Anemo", "Electro", "Dendro", "Cryo", "Geo"] as const;
export type Element = (typeof ELEMENTS)[number];

export type Item = { name: string; icon: string | null };
export type Worn = Item & { count: number };

/** A number as the site words it, such as "46.6%". */
export type Stat = Item & { text: string };

export type Talents = { normal: number; skill: number; burst: number };

export type Progress = {
  level: number;
  ascension: number;
  /** Null for the Traveler, as are the talents: `elements` has theirs. */
  constellation: number | null;
  talents: Talents | null;
  /** The Traveler's known elements, the selected one first. Older sites leave it out. */
  elements?: { element: string; selected: boolean; constellation: number; talents: Talents }[];
  weapon: (Item & { rarity: number; level: number; maxLevel: number; refinement: number; stats: Stat[] }) | null;
  sets: Worn[];
  /** Totals with all of that. Empty when the site can't work them out. */
  stats: Stat[];
  /** Worn pieces, flower to circlet. */
  artifacts: (Omit<Item, "name"> & {
    slot: string;
    set: string;
    rarity: number;
    level: number;
    main: Stat;
    substats: Stat[];
  })[];
};

export type Character = {
  id: string;
  name: string;
  /** Null for the Traveler, who can be any. */
  element: Element | null;
  weaponType: string;
  rarity: number;
  /** Not released yet. */
  beta: boolean;
  icon: string | null;
  /** Wide wish art, for the panel. */
  splash: string | null;
  art: string | null;
  owned: boolean;
  /** Null when no levels are saved. */
  progress: Progress | null;
  /** What a goal can be added for: one, or one per element for the Traveler. */
  goals: {
    item: string;
    element: string;
    suggested: string | null;
    /** The id in `separateBuilds` they wear. Older sites leave it out, as for anyone with one build or no gear. */
    build?: string;
  }[];
};

export type Characters = {
  /** Whether a roster was ever uploaded. Without one, nothing is known of who is owned. */
  hasRoster: boolean;
  characters: Character[];
};

/** Pieces a build takes: `count` of any one of `sets`. */
export type Want = { sets: string[]; count: number };

/** What the site's Builds tab shows, best first. */
export type Build = {
  /** `fallback`: usable, but less recommended. Always last. */
  weapons: (Item & { fallback?: boolean })[];
  sets: {
    name: string;
    icons: (string | null)[];
    wants: Want[];
    /** What the set only works with, such as "Furina teams". */
    teams?: string;
    fallback?: boolean;
  }[];
  mainStats: { slot: string; icon: string | null; stats: string[] }[];
  substats: Item[];
  talents?: {
    targets: (Item & { level: number; crown: boolean; tip: string[] })[];
    lowPriority: {
      ranked: boolean;
      rows: (Item & { rank: number; tied: boolean; conditional?: boolean })[];
    } | null;
  };
  invest: {
    title: string;
    subtitle?: string;
    fromGuide: boolean;
    rows: (Item & {
      rank: string | null;
      gain: string | null;
      tier: string | null;
      /** Percent of the card's largest gain. */
      bar: number;
      tone: "strong" | "mild" | "flat";
      crown: string | null;
      /** What the gain measures, then its range across teams. */
      tip: string[];
    })[];
  }[];
};

export type Builds = {
  title: string;
  skills: { normal: string | null; skill: string | null; burst: string | null };
  /** All six, in order. */
  constellations: Item[];
  /** The character changed since these were worked out, so there are none. */
  outdated: boolean;
  /** For a character with several builds, a mix of them all. */
  builds: Build | null;
  /** Each build of a character with several, in the site's order. Older sites leave it out. */
  separateBuilds?: (Build & { id: string; name: string })[];
};

export type Filter = { search: string; elements: readonly Element[] };

/** The constellation and talents to show under an element, or null when they aren't known. */
export function leveled(
  { constellation, talents, elements }: Progress,
  shown: string | null,
): { constellation: number; talents: Talents } | null {
  if (constellation !== null && talents) return { constellation, talents };
  return elements?.find(({ element }) => element === shown) ?? null;
}

/**
 * Which goal, and so which element, a character opens on: the one chosen, the
 * Traveler's element as last synced, one with a goal, or the first.
 */
export function opening<Goal extends { item: string; element: string }>(
  { goals, progress }: { goals: Goal[]; progress: Pick<Progress, "elements"> | null },
  chosen: string | undefined,
  planned: (item: string) => boolean,
): Goal | undefined {
  const synced = progress?.elements?.find(({ selected }) => selected)?.element;
  return (
    goals.find(({ item }) => item === chosen) ??
    goals.find(({ element }) => element === synced) ??
    goals.find(({ item }) => planned(item)) ??
    goals[0]
  );
}

/**
 * The build to show: the one `picked`, else the one `worn`, else the first. All
 * of it is that build's own, so what it lacks stays missing. Anyone with one build, and an
 * answer from an older site, has only `builds`.
 */
export function shownBuild(
  { builds, separateBuilds }: Pick<Builds, "builds" | "separateBuilds">,
  picked?: string,
  worn?: string,
): { build: Build | null; id?: string } {
  const find = (wanted?: string) => separateBuilds?.find(({ id }) => id === wanted);
  const build = find(picked) ?? find(worn) ?? separateBuilds?.[0];
  return build ? { build, id: build.id } : { build: builds };
}

/** Lower case, without accents or punctuation: "yae-miko" finds "Yae Miko". */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[^\p{L}\p{N}]/gu, "")
    .toLowerCase();
}

/** Fits under an icon: "Kaedehara Kazuha" is "Kazuha", but "Yae Miko" stays. */
export function shortName(name: string): string {
  return name.length <= 11 ? name : name.slice(name.lastIndexOf(" ") + 1);
}

/** Matching characters: owned first, then by level, rarity and name. */
export function list(characters: Character[], { search, elements }: Filter): Character[] {
  const wanted = plain(search);
  const level = ({ progress }: Character) => progress?.level ?? 0;
  return characters
    .filter(
      ({ name, element }) =>
        plain(name).includes(wanted) &&
        (!elements.length || (element !== null && elements.includes(element))),
    )
    .sort(
      (a, b) =>
        Number(b.owned) - Number(a.owned) ||
        level(b) - level(a) ||
        b.rarity - a.rarity ||
        a.name.localeCompare(b.name, "en") ||
        (a.id < b.id ? -1 : 1),
    );
}

/** Whether the worn sets fill every part of a build, each with another set. */
export function wears(worn: Worn[], wants: Want[]): boolean {
  const [want, ...rest] = wants;
  if (!want) return true;
  return worn.some(
    (set) =>
      set.count >= want.count &&
      want.sets.includes(set.name) &&
      wears(
        worn.filter((other) => other !== set),
        rest,
      ),
  );
}

/** Where an arrow key goes from `at` in a grid, or null when it isn't one. */
export function step(key: string, at: number, count: number, columns: number): number | null {
  const to = {
    ArrowLeft: at - 1,
    ArrowRight: at + 1,
    ArrowUp: at - columns,
    ArrowDown: at + columns,
    Home: 0,
    End: count - 1,
  }[key];
  if (to === undefined) return null;
  return to >= 0 && to < count ? to : at;
}
