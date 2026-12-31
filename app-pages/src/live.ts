import { gameDay, type Levels, type Need, type Section } from "./planner.ts";

/** What the app sends: the materials left, by where the site says to get them. */
export type Group = {
  kind: string;
  name: string;
  /** Boss or enemy portrait. Missing from an older app or site. */
  icon?: string | null;
  days: string[] | null;
  rows: Row[];
};

type Row = Omit<Need, "icon"> & { id: string; icon: string | null };

export type Selection = { scope: "starred" | "all" } | { scope: "goal"; goal: string };

export type LiveGoal = {
  id: string;
  name: string;
  kind: string;
  starred: boolean;
  summary: string | null;
  icon: string | null;
  /** The character or weapon. Null from an older site, as are the levels. */
  item: string | null;
  start: SiteLevels | null;
  target: SiteLevels | null;
};

export type SiteLevels = {
  level: number;
  ascension: number;
  /** A weapon has none. */
  talents?: { normal: number; skill: number; burst: number } | null;
};

/** Something a goal can be added for. */
export type Choice = {
  kind: string;
  item: string;
  name: string;
  owned: boolean;
  icon: string | null;
};

/** One change, as the site takes it. */
export type Edit =
  | { edit: "audit"; ids: string[] }
  | { edit: "add"; id: string; kind: string; item: string }
  | { edit: "target"; id: string; target: SiteLevels }
  | { edit: "star"; id: string; starred: boolean }
  | { edit: "remove"; id: string };

export const fromSite = ({ level, ascension, talents }: SiteLevels): Levels => ({
  level,
  ascension,
  talents: talents ? [talents.normal, talents.skill, talents.burst] : [],
});

export function toSite({ level, ascension, talents }: Levels): SiteLevels {
  const [normal, skill, burst] = talents;
  if (normal === undefined || skill === undefined || burst === undefined) return { level, ascension };
  return { level, ascension, talents: { normal, skill, burst } };
}

/** Lower case, without accents or punctuation. Spaces stay. */
export const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .toLowerCase();

/** The choices whose name has every word searched for, in the site's order. */
export function matching(choices: Choice[], search: string): Choice[] {
  const words = plain(search).split(" ").filter(Boolean);
  return choices.filter(({ name }) => words.every((word) => plain(name).includes(word)));
}

const HOST = "https://api.lightkeepers.moe/";
/** The site sends no icon for Mora. */
const MORA = HOST + "genshin/ui/UI_ItemIcon_202.webp";

/** The site's icon, or the logo when there is none it may load. */
export const iconOf = (icon: string | null) =>
  icon?.startsWith(HOST) ? icon : "lightkeepers-mark.png";

/** Same order and labels as the site's materialTabs. */
const SECTIONS = [
  { title: "Domains", kind: "domain" },
  { title: "Weekly bosses", kind: "weekly" },
  { title: "World bosses", kind: "boss" },
  { title: "Enemies", kind: "enemy" },
  { title: "Specialties and gems", kind: "other" },
  { title: "Mora and EXP", kind: "exp" },
];

/** The groups as sections, with the domains open today first. */
export function sections(groups: Group[], today: string): Section[] {
  const out = new Map<string, Section>(SECTIONS.map(({ kind, title }) => [kind, { title, cards: [] }]));
  for (const { kind, name, icon, days, rows } of groups) {
    const open = !days || days.includes(today);
    const note = days ? (open ? "Open today" : days.join(", ")) : "";
    const needs = rows.map((row) => ({
      ...row,
      icon: iconOf(row.icon ?? (row.name === "Mora" ? MORA : null)),
    }));
    const section = out.get(kind) ?? out.get("other")!;
    section.cards.push({ title: name, art: icon?.startsWith(HOST) ? icon : null, note, open, needs });
  }
  out.get("domain")!.cards.sort((a, b) => Number(b.open) - Number(a.open));
  return [...out.values()].filter(({ cards }) => cards.length);
}

/** Hours from UTC of the account's server, from the UID's region digit. */
export function serverOffset(uid: number | null): number {
  const region = uid === null ? "" : String(uid).slice(0, -8);
  if (region === "6") return -5;
  if (region === "7") return 1;
  // Unknown: assume the player's own day.
  return region ? 8 : -new Date().getTimezoneOffset() / 60;
}

export const today = (uid: number | null, now = Date.now()) => gameDay(now, serverOffset(uid));
