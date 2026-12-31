/** Levels a goal can go from and to, and what the planner shows of its materials. */

export type Levels = {
  level: number;
  /** 0 to 6. Level 80 with ascension 6 shows as "80/90". */
  ascension: number;
  /** Attack, skill, burst. A weapon has none. */
  talents: number[];
};

/** Level 80 is both "80/80" and, once ascended, "80/90". */
export type Stop = Pick<Levels, "level" | "ascension">;

export type Stock = { name: string; icon: string; held: number };

const CAPS = [20, 40, 50, 60, 70, 80, 90];
const TALENT_CAPS = [1, 1, 2, 4, 6, 8, 10];
export const TALENTS = ["Attack", "Skill", "Burst"] as const;

export const cap = (ascension: number): number => CAPS[ascension]!;
export const talentCap = (ascension: number): number => TALENT_CAPS[ascension]!;
const minLevel = (ascension: number) => (ascension ? cap(ascension - 1) : 1);
const forLevel = (level: number) => CAPS.findIndex((most) => level <= most);
const forTalent = (talent: number) => TALENT_CAPS.findIndex((most) => talent <= most);

/** A target that is reachable and never behind the start. */
export function reachable(start: Levels, target: Levels): Levels {
  const talents = target.talents.map((to, i) => Math.min(10, Math.max(to, start.talents[i]!)));
  const level = Math.min(90, Math.max(target.level, start.level));
  const ascension = Math.max(
    start.ascension,
    target.ascension,
    forLevel(level),
    ...talents.map(forTalent),
  );
  return { level: Math.max(level, minLevel(ascension)), ascension, talents };
}

/** Changing the level lowers talents that need a higher one. */
export function withLevel(start: Levels, target: Levels, { level, ascension }: Stop): Levels {
  return reachable(start, {
    level,
    ascension,
    talents: target.talents.map((t) => Math.min(t, talentCap(ascension))),
  });
}

/** Changing a talent raises the level when it needs a higher one. */
export function withTalent(start: Levels, target: Levels, i: number, talent: number): Levels {
  return reachable(start, { ...target, talents: target.talents.with(i, talent) });
}

/** What to choose from: where it is, then each cap above that, before and after ascending. */
export const levelStops = ({ level, ascension }: Levels): Stop[] => [
  { level, ascension },
  ...CAPS.flatMap((most, at) =>
    [
      { level: most, ascension: at },
      { level: most, ascension: at + 1 },
    ].filter((stop) => stop.ascension < CAPS.length && after(stop, { level, ascension })),
  ),
];

export const after = (a: Stop, b: Stop) =>
  a.ascension > b.ascension || (a.ascension === b.ascension && a.level > b.level);

/** The level and its cap, like the site: "80/90". */
export const levelText = ({ level, ascension }: Levels) => `${level}/${cap(ascension)}`;

/** "Lv. 80/90 → 90/90, Talents 1/8/7 → 1/9/9", or "" when there is nothing to raise. */
export function summary(start: Levels, target: Levels): string {
  const change = (from: string, to: string) => (from === to ? "" : `${from} → ${to}`);
  const level = change(levelText(start), levelText(target));
  const talents = change(start.talents.join("/"), target.talents.join("/"));
  return [level && `Lv. ${level}`, talents && `Talents ${talents}`].filter(Boolean).join(", ");
}

export type Need = Stock & { needed: number };
export type Card = {
  title: string;
  /** Boss or enemy portrait. */
  art: string | null;
  note: string;
  open: boolean;
  needs: Need[];
};
export type Section = { title: string; cards: Card[] };

/** How many materials are left. */
export function unfinished(sections: Section[]): number {
  return sections
    .flatMap(({ cards }) => cards.flatMap(({ needs }) => needs))
    .filter(({ held, needed }) => held < needed).length;
}

/** Weekday in the game, where a day starts at 4 AM on the server. */
export function gameDay(now: number, serverOffset: number): string {
  const day = new Date(now + (serverOffset - 4) * 3_600_000).getUTCDay();
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day]!;
}
