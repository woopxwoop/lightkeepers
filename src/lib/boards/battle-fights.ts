/** The fights and teams behind one season on the Battles history pages. */
import { abyssFloors } from "#lib/boards/abyss-seasons.js";
import {
  STYGIAN_DIFFICULTIES,
  type ServerBattles,
} from "#lib/boards/battle-history.js";
import { stygianSummary, type Battles } from "#lib/boards/battle-summary.js";
import { stygianSeason } from "#lib/boards/stygian-seasons.js";
import { difficultyName } from "#lib/roster/theater-view.js";

type Win = Battles["wins"][number];

/** A team that won, and what it beat. */
export type Fight = {
  key: string;
  /** "Glacial Wolf", "Act 10", "Arcana 1" */
  label: string;
  /** `UI_*` picture of the boss, when known. */
  icon: string | null;
  /** Game ids. */
  team: number[];
  seconds: number | null;
  /** Theater acts only: whether it earned the Stella. */
  stella: boolean | null;
  /** Set when it isn't the season's own difficulty. */
  difficulty: string | null;
};

const winsIn = (
  mode: Win["mode"],
  scheduleId: string,
  { server, battles }: ServerBattles,
) =>
  battles.wins.filter(
    (w) =>
      w.mode === mode && w.server === server && w.scheduleId === scheduleId,
  );

const teamKey = (w: Pick<Win, "team" | "travelerElement">) =>
  `${w.team.join("-")}${w.travelerElement}`;

const slowest = Number.MAX_SAFE_INTEGER;
/** Best result, then fastest. The team breaks ties, so order never matters. */
const byBest = (a: Win, b: Win) =>
  b.difficulty - a.difficulty ||
  (b.result ?? 0) - (a.result ?? 0) ||
  (a.seconds ?? slowest) - (b.seconds ?? slowest) ||
  teamKey(a).localeCompare(teamKey(b));

const fight = (
  w: Pick<Win, "stage" | "team" | "travelerElement" | "seconds"> & {
    difficulty?: number;
    part?: number;
  },
  rest: Pick<Fight, "label" | "icon"> & Partial<Fight>,
): Fight => ({
  key: [w.difficulty, w.stage, w.part, teamKey(w)].join(":"),
  team: w.team,
  seconds: w.seconds,
  stella: null,
  difficulty: null,
  ...rest,
});

export type StygianField = {
  name: string;
  icon: string | null;
  /** From the game's own record, or the best saved. Null without a solo win. */
  win: Fight | null;
  /** Other teams that beat it, best first. */
  others: Fight[];
};

export function stygianFields(
  scheduleId: string,
  account: string,
  saved: ServerBattles,
): StygianField[] {
  const { server, battles } = saved;
  const scope = { account, server, scheduleId };
  const bosses = stygianSeason(scheduleId, server)?.bosses;
  const wins = winsIn("stygian", scheduleId, saved).sort(byBest);
  // A run is one attempt, so its teams and times are never mixed with others.
  const summary = stygianSummary(scope, battles.reads);
  const newest = battles.reads
    .filter((r) => r.server === server && r.scheduleId === scheduleId)
    .sort((a, b) => Date.parse(b.readAt) - Date.parse(a.readAt))[0];
  const run = summary && newest?.run;
  const top = run?.difficulty ?? wins[0]?.difficulty;

  return [1, 2, 3].map((stage) => {
    const { name, icon } = bosses?.[stage - 1] ?? {
      name: `Fight ${stage}`,
      icon: null,
    };
    const here = wins.filter((w) => w.stage === stage);
    const main = run
      ? run.fights.find((f) => f.stage === stage)
      : here.find((w) => w.difficulty === top);
    const isMain = (w: Win) =>
      !!main && w.difficulty === top && teamKey(w) === teamKey(main);
    return {
      name,
      icon,
      win: main ? fight(main, { label: name, icon }) : null,
      others: here
        .filter((w) => !isMain(w))
        .map((w) =>
          fight(w, {
            label: name,
            icon,
            difficulty:
              w.difficulty === top
                ? null
                : (STYGIAN_DIFFICULTIES[w.difficulty - 1] ?? null),
          }),
        ),
    };
  });
}

export type AbyssChamber = {
  /** "12-1" */
  label: string;
  /** Null when no win was saved. */
  stars: number | null;
  /** The best team saved for each half. */
  halves: [Fight | null, Fight | null];
};
export type AbyssFloor = { floor: number; chambers: AbyssChamber[] };

/** Floor 12, then every other floor with a win saved. */
export function abyssFights(
  scheduleId: string,
  saved: ServerBattles,
): AbyssFloor[] {
  const wins = winsIn("abyss", scheduleId, saved).sort(byBest);
  return abyssFloors(scheduleId)
    .filter(
      ({ floor, stages }) =>
        floor === 12 || wins.some((w) => stages.includes(w.stage)),
    )
    .map(({ floor, stages }) => ({
      floor,
      chambers: stages.map((stage, i) => {
        const label = `${floor}-${i + 1}`;
        const here = wins.filter((w) => w.stage === stage);
        const half = (part: number) => {
          const best = here.find((w) => w.part === part);
          return best ? fight(best, { label, icon: null }) : null;
        };
        return {
          label,
          stars: here.length ? (here[0]!.result ?? 0) : null,
          halves: [half(1), half(2)],
        };
      }),
    }));
}

const MOST_HIGHLIGHTS = 3;

/**
 * The last act won and the Arcana, or the last boss acts when there are no
 * Arcana. Every other win, on any difficulty, is in `rest`.
 */
export function theaterFights(
  scheduleId: string,
  saved: ServerBattles,
): { top: Fight[]; rest: Fight[] } {
  const wins = winsIn("theater", scheduleId, saved).sort(byBest);
  const hardest = wins[0]?.difficulty;
  const season = saved.theaterSeasons.find(
    (s) => String(s.seasonId) === scheduleId,
  );

  const stagesOf = (difficulty: number) =>
    season?.difficulties.find((d) => d.difficulty === difficulty);
  const stageOf = (w: Win) => {
    const level = stagesOf(w.difficulty);
    return w.part
      ? level?.acts
          .find((a) => a.act === w.part)
          ?.stages.find((s) => s.id === w.stage)
      : level?.arcana.find((a) => a.stage.id === w.stage)?.stage;
  };
  /** Numbered as in the season, or by stage among those saved. */
  const arcanaNumber = (w: Win) => {
    const known = stagesOf(w.difficulty)?.arcana.map((a) => a.stage.id) ?? [];
    const ids = known.includes(w.stage)
      ? known
      : [
          ...new Set(
            wins
              .filter((o) => !o.part && o.difficulty === w.difficulty)
              .map((o) => o.stage),
          ),
        ].sort((a, b) => a - b);
    return ids.indexOf(w.stage) + 1;
  };
  const show = (w: Win) =>
    fight(w, {
      label: w.part ? `Act ${w.part}` : `Arcana ${arcanaNumber(w)}`,
      icon: stageOf(w)?.enemies[0]?.icon ?? null,
      stella: w.part && w.result !== null ? w.result === 1 : null,
      difficulty:
        w.difficulty === hardest ? null : difficultyName(w.difficulty),
    });

  const own = wins.filter((w) => w.difficulty === hardest);
  /** The best win of each act or Arcana. */
  const best = own.filter(
    (w, i) =>
      own.findIndex(
        (o) => o.part === w.part && (o.part || o.stage === w.stage),
      ) === i,
  );
  const acts = best.filter((w) => w.part).sort((a, b) => a.part - b.part);
  const arcana = best
    .filter((w) => !w.part)
    .sort((a, b) => arcanaNumber(a) - arcanaNumber(b));
  const last = acts.at(-1);
  const top = arcana.length
    ? [...(last ? [last] : []), ...arcana]
    : acts
        .filter((w) => w === last || !season || stageOf(w)?.boss)
        .slice(-MOST_HIGHLIGHTS);
  const rest = wins
    .filter((w) => !top.includes(w))
    .sort(
      (a, b) =>
        b.difficulty - a.difficulty ||
        (a.part || Infinity) - (b.part || Infinity) ||
        byBest(a, b),
    );
  return { top: top.map(show), rest: rest.map(show) };
}
