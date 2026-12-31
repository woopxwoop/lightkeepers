import { floor12Stages } from "#lib/boards/abyss-seasons.js";
import type { BattleTeam, StygianRecord } from "#lib/boards/battle-teams.js";
import type { TheaterSeason } from "#lib/types/theater.js";

type Scope = { account: string; server: string; scheduleId: string };

/** A player's saved battles, as `/api/battles` sends them. */
export type Battles = {
  wins: (Scope & BattleTeam)[];
  reads: (Scope & StygianRecord)[];
};

export type BattleWin = Scope &
  Pick<BattleTeam, "mode" | "difficulty" | "stage" | "part" | "result">;
export type MenuRead = Scope & {
  readAt: string;
  run: {
    difficulty: number;
    fights: Pick<BattleTeam, "stage" | "seconds">[];
  } | null;
};

function matches(scope: Scope, row: Scope) {
  return (
    row.account === scope.account &&
    row.server === scope.server &&
    row.scheduleId === scope.scheduleId
  );
}

function progress(value: number, total: number | null) {
  return { value, total, plus: value !== total };
}

export function abyssSummary(scope: Scope, wins: BattleWin[]) {
  const stages = floor12Stages(scope.scheduleId);
  const best = new Map<number, number>();
  for (const win of wins) {
    if (
      win.mode !== "abyss" ||
      !matches(scope, win) ||
      !stages.includes(win.stage) ||
      win.result === null
    )
      continue;
    best.set(win.stage, Math.max(best.get(win.stage) ?? 0, win.result));
  }
  const chambers = stages.map((stage) => best.get(stage) ?? null);
  return {
    chambers,
    stars: progress(
      [...best.values()].reduce((a, b) => a + b, 0),
      9,
    ),
  };
}

// Historical seasons verified against the game's season data through season 33.
export function historicalTotals(id: number, difficulty: number) {
  const acts = [0, 3, 6, 8, 10, 10][difficulty];
  if (
    !acts ||
    id < 3 ||
    id > 33 ||
    (difficulty === 4 && id < 5) ||
    (difficulty === 5 && id < 18)
  )
    return null;
  return { acts, arcana: difficulty === 5 ? 2 : 0 };
}

export function theaterSummary(
  scope: Scope,
  wins: BattleWin[],
  seasons: TheaterSeason[],
) {
  const rows = wins.filter((w) => w.mode === "theater" && matches(scope, w));
  if (!rows.length) return null;
  const difficulty = Math.max(...rows.map((w) => w.difficulty));
  const chosen = rows.filter((w) => w.difficulty === difficulty);
  const acts = Math.max(...chosen.map((w) => w.part));
  const arcana = new Set(chosen.filter((w) => !w.part).map((w) => w.stage))
    .size;
  const id = Number(scope.scheduleId);
  const season = seasons.find((s) => s.seasonId === id);
  const level = season?.difficulties.find((d) => d.difficulty === difficulty);
  const totals = level
    ? { acts: level.acts.length, arcana: level.arcana.length }
    : season
      ? null
      : historicalTotals(id, difficulty);
  return {
    difficulty,
    acts: acts ? progress(acts, totals?.acts ?? null) : null,
    arcana: arcana ? progress(arcana, totals?.arcana || null) : null,
  };
}

export function stygianSummary(scope: Scope, reads: MenuRead[]) {
  const rows = reads.filter((r) => matches(scope, r));
  const newest = Math.max(...rows.map((r) => Date.parse(r.readAt)));
  const latest = rows.filter((r) => Date.parse(r.readAt) === newest);
  const run = latest[0]?.run;
  if (!run || latest.some((r) => JSON.stringify(r.run) !== JSON.stringify(run)))
    return null;
  const fights = run.fights;
  const complete =
    [1, 2, 3].every((stage) =>
      fights.some((f) => f.stage === stage && f.seconds !== null),
    ) && fights.length === 3;
  return {
    difficulty: run.difficulty,
    fights: { value: fights.length, total: 3, plus: !complete },
    seconds: complete ? fights.reduce((sum, f) => sum + f.seconds!, 0) : null,
  };
}
