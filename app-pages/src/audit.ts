/** The site chooses who to check, how to rank them and what they can add to Goals. */
import type { Character } from "./characters.ts";

export type Portrait = Pick<Character, "id" | "name" | "element" | "icon" | "splash">;
export type Level = {
  current: number;
  target: number;
  cap: number;
  targetCap: number;
  reached: boolean;
  icon: string | null;
};
export type Talent = {
  kind: "normal" | "skill" | "burst";
  label: string;
  name: string;
  current: number;
  target: number;
  currentPct: number;
  targetPct: number;
  reached: boolean;
};
export type Checked = Portrait & {
  usage: string | null;
  planner: "add" | "in_planner" | "full" | "none";
  level: Level | null;
  weapon: Level | null;
  talents: Talent[];
};
export type Audit = {
  hasRoster: boolean;
  buildNext: Checked[];
  onTrack: Checked[];
  ignored: Portrait[];
  emptyMessage: string;
  skipped: number;
  ungraded: string | null;
};
export const filters = { buildNext: "Build next", onTrack: "On track", ignored: "Ignored" } as const;
export type Filter = keyof typeof filters;
export type Row = Checked | Portrait;
export const checked = (row: Row): row is Checked => "talents" in row;

/** A level and its ascension share one tile and count as one gap. */
export function behind(row: Checked) {
  return [row.level, row.weapon, ...row.talents].filter((meter) => meter && !meter.reached).length;
}

/** Whose talent icons to show: the Traveler's follow the selected element, or none until it is known. */
export function kitOf(id: string, characters: Character[] | undefined): string | undefined {
  if (id !== "PlayerBoy" && id !== "PlayerGirl") return id;
  const traveler = characters?.find((character) => character.id === id);
  const selected = traveler?.progress?.elements?.find(({ selected }) => selected)?.element;
  return traveler?.goals.find(({ element }) => element === selected)?.item;
}

/** A just-ignored character stays in the detail pane for undo, even after leaving the list. */
export function selection(data: Audit, filter: Filter, picked?: string, held?: string): Row | undefined {
  if (held) {
    const row = [...data.ignored, ...data.buildNext, ...data.onTrack].find((r) => r.id === held);
    if (row) return row;
  }
  const rows = data[filter];
  return rows.find((row) => row.id === picked) ?? rows[0];
}
