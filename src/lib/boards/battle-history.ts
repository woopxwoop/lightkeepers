/**
 * What the Battles pages say about each season a player has saved. The counting
 * rules are in `battle-summary.ts`; this adds names, dates and pictures.
 */
import { abyssSeason, abyssSeasonIds } from "#lib/boards/abyss-seasons.js";
import type { GameServer } from "#lib/boards/battle-chronicle.js";
import {
  abyssSummary,
  stygianSummary,
  theaterSummary,
  type Battles,
} from "#lib/boards/battle-summary.js";
import { serverTime } from "#lib/boards/server-time.js";
import {
  stygianSeason,
  stygianSeasonIds,
} from "#lib/boards/stygian-seasons.js";
import { difficultyName } from "#lib/roster/theater-view.js";
import type { TheaterSeason } from "#lib/types/theater.js";

export const BATTLE_MODES = ["stygian", "abyss", "theater"] as const;
export type HistoryMode = (typeof BATTLE_MODES)[number];

export const MODE_NAMES: Record<HistoryMode, string> = {
  stygian: "Stygian",
  abyss: "Abyss",
  theater: "Theater",
};

export const STYGIAN_DIFFICULTIES = [
  "Normal",
  "Advancing",
  "Hard",
  "Menacing",
  "Fearless",
  "Dire",
];
const THEATER_ART = "UI_NameCardPic_RoleCombat2_P";

/** `plus`: at least this many, since some may not have been saved. */
export type Progress = { value: number; total: number | null; plus: boolean };

export type SeasonResult =
  | { kind: "time"; seconds: number }
  | ({ kind: "stars" | "acts" | "arcana" | "fights" } & Progress)
  | { kind: "none"; text: string };

export type SeasonSummary = {
  mode: HistoryMode;
  scheduleId: string;
  /** "v7.3" or "December 2026". */
  title: string;
  /** "v7.3" or "Dec 2026". */
  shortTitle: string;
  difficulty: string | null;
  result: SeasonResult;
  /** Theater, beside the acts. */
  arcana: Progress | null;
  /** `UI_*` pictures: Stygian's three bosses, or one. */
  art: string[];
};

/** What every season has, saved or not. Times are null when not known. */
type SeasonInfo = Pick<SeasonSummary, "title" | "shortTitle" | "art"> & {
  opens: string | null;
  closes: string | null;
};

/** One server's battles. A player's servers are different game accounts. */
export type ServerBattles = {
  server: GameServer;
  battles: Battles;
  theaterSeasons: TheaterSeason[];
};

/** Servers with anything saved, the one with the most first. */
export function savedServers({ wins, reads }: Battles): GameServer[] {
  const rows = new Map<string, number>();
  for (const { server } of [...wins, ...reads])
    rows.set(server, (rows.get(server) ?? 0) + 1);
  return [...rows]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([server]) => server as GameServer);
}

const monthName = (day: string, month: "long" | "short") =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    month,
    year: "numeric",
    timeZone: "UTC",
  });

const monthly = (day: string) => ({
  title: monthName(day, "long"),
  shortTitle: monthName(day, "short"),
});

const unknownSeason = (scheduleId: string) => {
  const title = `Season ${scheduleId}`;
  return { title, shortTitle: title };
};

/** Theater season 3 was July 2024, and there has been one a month since. */
function theaterMonth(id: number): string | null {
  if (id < 3) return null;
  return new Date(Date.UTC(2024, 6 + id - 3)).toISOString().slice(0, 10);
}

function theaterInfo(
  scheduleId: string,
  { server, theaterSeasons }: ServerBattles,
): SeasonInfo {
  const season = theaterSeasons.find((s) => String(s.seasonId) === scheduleId);
  const at = (stamp: string) => serverTime(stamp.replace(" ", "T"), server);
  const day =
    season?.beginTime.slice(0, 10) ?? theaterMonth(Number(scheduleId));
  return {
    ...(day ? monthly(day) : unknownSeason(scheduleId)),
    art: [THEATER_ART],
    opens: season ? at(season.beginTime) : null,
    closes: season ? at(season.endTime) : null,
  };
}

function seasonInfo(
  mode: HistoryMode,
  scheduleId: string,
  saved: ServerBattles,
): SeasonInfo {
  if (mode === "theater") return theaterInfo(scheduleId, saved);
  const unknown = {
    ...unknownSeason(scheduleId),
    art: [],
    opens: null,
    closes: null,
  };
  if (mode === "abyss") {
    const season = abyssSeason(scheduleId, saved.server);
    if (!season) return unknown;
    const { opens, closes, blessing } = season;
    return { ...monthly(opens.slice(0, 10)), art: [blessing], opens, closes };
  }
  const season = stygianSeason(scheduleId, saved.server);
  if (!season) return unknown;
  const { version, opens, closes, bosses } = season;
  const title = `v${version}`;
  const art = bosses.map((boss) => boss.icon);
  return { title, shortTitle: title, art, opens, closes };
}

type Result = Pick<SeasonSummary, "difficulty" | "result" | "arcana">;

function stygianResult(
  scope: { account: string; server: string; scheduleId: string },
  { battles }: ServerBattles,
): Result {
  const summary = stygianSummary(scope, battles.reads);
  const hardest = Math.max(
    ...battles.wins
      .filter(
        (w) =>
          w.mode === "stygian" &&
          w.server === scope.server &&
          w.scheduleId === scope.scheduleId,
      )
      .map((w) => w.difficulty),
  );
  const difficulty =
    STYGIAN_DIFFICULTIES[(summary?.difficulty ?? hardest) - 1] ?? null;
  const result: SeasonResult =
    summary?.seconds != null
      ? { kind: "time", seconds: summary.seconds }
      : summary && summary.fights.value < summary.fights.total
        ? // The game's own record, so nothing is missing from it.
          { kind: "fights", ...summary.fights, plus: false }
        : { kind: "none", text: "No total time yet" };
  return { difficulty, result, arcana: null };
}

function seasonResult(
  mode: HistoryMode,
  scheduleId: string,
  account: string,
  saved: ServerBattles,
): Result {
  const { server, battles, theaterSeasons } = saved;
  const scope = { account, server, scheduleId };
  if (mode === "stygian") return stygianResult(scope, saved);
  if (mode === "abyss") {
    const { stars, chambers } = abyssSummary(scope, battles.wins);
    return {
      difficulty: null,
      result: chambers.some((best) => best !== null)
        ? { kind: "stars", ...stars }
        : { kind: "none", text: "No wins yet" },
      arcana: null,
    };
  }
  const summary = theaterSummary(scope, battles.wins, theaterSeasons)!;
  const { acts, arcana } = summary;
  return {
    difficulty: difficultyName(summary.difficulty),
    result: acts ? { kind: "acts", ...acts } : { kind: "arcana", ...arcana! },
    arcana: acts ? arcana : null,
  };
}

/** Every season saved in this mode, newest first. */
export function seasonSummaries(
  mode: HistoryMode,
  account: string,
  saved: ServerBattles,
): SeasonSummary[] {
  const { server, battles } = saved;
  const ids = new Set(
    [
      ...battles.wins.filter((w) => w.mode === mode),
      ...(mode === "stygian" ? battles.reads : []),
    ]
      .filter((row) => row.server === server)
      .map((row) => row.scheduleId),
  );
  return [...ids]
    .sort((a, b) => Number(b) - Number(a))
    .map((scheduleId) => {
      const { title, shortTitle, art } = seasonInfo(mode, scheduleId, saved);
      const result = seasonResult(mode, scheduleId, account, saved);
      return { mode, scheduleId, title, shortTitle, art, ...result };
    });
}

/** True when an app that wasn't open may have missed wins. */
export function mayMissWins({ mode, result, arcana }: SeasonSummary): boolean {
  if (mode === "stygian") return false;
  return (
    result.kind === "none" ||
    ("plus" in result && result.plus) ||
    !!arcana?.plus
  );
}

/** The season being played now, or null between seasons or when not known. */
function runningSeason(mode: HistoryMode, saved: ServerBattles, now: Date) {
  const ids =
    mode === "stygian"
      ? stygianSeasonIds
      : mode === "abyss"
        ? abyssSeasonIds
        : saved.theaterSeasons.map((s) => String(s.seasonId));
  const time = now.toISOString();
  for (const scheduleId of ids) {
    const info = seasonInfo(mode, scheduleId, saved);
    if (info.opens! <= time && time < info.closes!)
      return { scheduleId, ...info };
  }
  return null;
}

const shortDate = (time: string) =>
  new Date(time).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });

export type ModeCard = {
  mode: HistoryMode;
  /** The newest one saved, or null. */
  season: SeasonSummary | null;
  /** The quiet line under it. */
  note: string | null;
  art: string[];
};

function cardNote(
  season: SeasonSummary,
  saved: ServerBattles,
  now: Date,
): string | null {
  if (season.mode === "stygian" && season.result.kind === "none")
    return "Open Stygian in the game";
  if (mayMissWins(season)) return "Some wins may be missing";
  const running = runningSeason(season.mode, saved, now);
  if (running && Number(running.scheduleId) > Number(season.scheduleId))
    return `Nothing from ${running.title.split(" ")[0]} yet`;
  const { closes } = seasonInfo(season.mode, season.scheduleId, saved);
  if (!closes) return null;
  const ended = closes <= now.toISOString();
  return `${ended ? "Ended" : "Ends"} ${shortDate(closes)}`;
}

/** The overview: each mode's newest saved season. */
export function modeCards(
  account: string,
  saved: ServerBattles,
  now: Date,
): ModeCard[] {
  return BATTLE_MODES.map((mode) => {
    const season = seasonSummaries(mode, account, saved)[0] ?? null;
    if (season)
      return {
        mode,
        season,
        note: cardNote(season, saved, now),
        art: season.art,
      };
    const newest = { stygian: stygianSeasonIds, abyss: abyssSeasonIds };
    const art =
      runningSeason(mode, saved, now)?.art ??
      (mode === "theater"
        ? [THEATER_ART]
        : seasonInfo(mode, newest[mode].at(-1)!, saved).art);
    return { mode, season, note: null, art };
  });
}
