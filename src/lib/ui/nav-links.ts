import { dev } from "$app/env";
import { resolve } from "$app/paths";

export const homePath = resolve("/");
export const abyssPath = resolve("tools/abyss");
export const stygianPath = resolve("tools/stygian");
const theaterPath = resolve("tools/theater");
const pullsPath = resolve("tools/pulls");
const plannerPath = resolve("tools/planner");
export const auditPath = resolve("tools/audit");
const charactersPath = resolve("characters");
/** The Account section opens on Characters. */
export const accountPath = charactersPath;
export const inventoryPath = resolve("inventory");
const historyPath = resolve("history");
export const pullHistoryPath = resolve("history/pulls");
export const battlesPath = resolve("history/battles");
/** What the Lightkeepers Desktop App is, and its download. */
export const appPath = resolve("app");
export const achievementsPath = resolve("achievements");
export const settingsPath = resolve("settings");
/** Where a GOOD file is imported. */
export const importPath = `${settingsPath}#import`;
/** Characters page in roster edit mode: where the roster is edited now. */
export const rosterPath = resolve("characters?edit=1");
export const patchNotesPath = resolve("patch-notes");

/**
 * Pull history isn't public yet, so only `vite dev` has it. Its pages, nav link
 * and tabs all read this.
 */
export const pullHistoryShown: boolean = dev;

export type NavLink = {
  label: string;
  path: string;
  /** Pages this link stands for, when that's more than `path` and under it. */
  within?: string;
  preload?: "hover";
};

export type NavSection = {
  id: "endgame" | "account" | "planner";
  label: string;
  /** One line saying what is inside (phone drawer). */
  hint: string;
  /** Pages shown as tabs; the first is where the section link goes. */
  links: [NavLink, ...NavLink[]];
};

/** The main nav, its tabs and the phone drawer all read this (ADR-0017). */
export const navSections: NavSection[] = [
  {
    id: "endgame",
    label: "Endgame",
    hint: "Abyss, Stygian and Theater",
    links: [
      { label: "Abyss", path: abyssPath, preload: "hover" },
      { label: "Stygian", path: stygianPath, preload: "hover" },
      { label: "Theater", path: theaterPath },
    ],
  },
  {
    id: "account",
    label: "Account",
    hint: "Characters, inventory, battles and achievements",
    links: [
      { label: "Characters", path: charactersPath },
      { label: "Inventory", path: inventoryPath },
      // Without pull history, Battles is all there is.
      pullHistoryShown
        ? { label: "History", path: pullHistoryPath, within: historyPath }
        : { label: "Battles", path: battlesPath },
      { label: "Achievements", path: achievementsPath },
    ],
  },
  {
    id: "planner",
    label: "Planner",
    hint: "What to build, pull and farm next",
    links: [
      { label: "Goals", path: plannerPath },
      { label: "Audit", path: auditPath },
      { label: "Pulls", path: pullsPath },
    ],
  },
];

/** What History holds, as tabs on each of its pages. */
export const historyLinks: [NavLink, ...NavLink[]] = pullHistoryShown
  ? [
      { label: "Pulls", path: pullHistoryPath },
      { label: "Battles", path: battlesPath },
    ]
  : [{ label: "Battles", path: battlesPath }];

/** Settings sections, for the avatar menu and the settings page's index. */
export const settingsLinks = [
  { id: "account", label: "Sign-in & sync", path: `${settingsPath}#account` },
  { id: "import", label: "Import & export", path: importPath },
  { id: "display", label: "Display", path: `${settingsPath}#display` },
] as const;

/** True on the page itself and anything nested under it. */
export function isPathActive(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function isLinkActive(pathname: string, link: NavLink): boolean {
  return isPathActive(pathname, link.within ?? link.path);
}

export function isSectionActive(
  pathname: string,
  section: NavSection,
): boolean {
  return section.links.some((link) => isLinkActive(pathname, link));
}
