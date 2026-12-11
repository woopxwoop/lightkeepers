import { resolve } from "$app/paths";

export const homePath = resolve("/");
export const abyssPath = resolve("tools/abyss");
export const stygianPath = resolve("tools/stygian");
const pullsPath = resolve("tools/pulls");
export const plannerPath = resolve("tools/planner");
export const auditPath = resolve("tools/audit");
const charactersPath = resolve("characters");
export const inventoryPath = resolve("inventory");
export const settingsPath = resolve("settings");
export const accountSettingsPath = `${settingsPath}?tab=account`;
/** Characters page in roster edit mode: where the roster is edited now. */
export const rosterPath = resolve("characters?edit=1");
export const patchNotesPath = resolve("patch-notes");

export type NavLink = {
  label: string;
  path: string;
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
    hint: "Spiral Abyss and Stygian Onslaught",
    links: [
      { label: "Abyss", path: abyssPath, preload: "hover" },
      { label: "Stygian", path: stygianPath, preload: "hover" },
    ],
  },
  {
    id: "account",
    label: "Account",
    hint: "Characters and inventory",
    links: [
      { label: "Characters", path: charactersPath },
      { label: "Inventory", path: inventoryPath },
    ],
  },
  {
    id: "planner",
    label: "Planner",
    hint: "What to build, pull and farm next",
    links: [
      { label: "Planner", path: plannerPath },
      { label: "Audit", path: auditPath },
      { label: "Pulls", path: pullsPath },
    ],
  },
];

/** Settings sections, for the avatar menu and the settings page. */
export const settingsLinks = [
  { tab: "account", label: "Sign-in & sync", path: accountSettingsPath },
  { tab: "display", label: "Display", path: `${settingsPath}?tab=display` },
] as const;

export type SettingsTab = (typeof settingsLinks)[number]["tab"];

/** True on the page itself and anything nested under it. */
export function isPathActive(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function isSectionActive(
  pathname: string,
  section: NavSection,
): boolean {
  return section.links.some((link) => isPathActive(pathname, link.path));
}

/** Requested settings tab; missing or unknown falls back to sign-in. */
export function settingsTabFromSearch(searchParams: {
  get(name: string): string | null;
}): SettingsTab {
  const raw = searchParams.get("tab");
  return settingsLinks.find((link) => link.tab === raw)?.tab ?? "account";
}
