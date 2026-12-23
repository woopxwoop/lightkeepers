/**
 * The Endgame pages for the companion app (docs/sync-endgame.md): the boards
 * `/tools/abyss` and `/tools/stygian` open on, or the ones the player's pins
 * give, and the Theater.
 *
 * No `$env` imports: the route binds the sources, tests pass fakes.
 */
import { abyssEndgameSolver } from "#lib/boards/abyss-board.js";
import { currentAbyssForecast } from "#lib/boards/abyss-forecast.js";
import {
  boardMissingCount,
  hasPins,
  pinsKey,
  pinTeam,
  seatFor,
  type PinBoard,
  type PinSeat,
} from "#lib/boards/board-pins.js";
import { boardSlotRate } from "#lib/boards/board-solutions.js";
import {
  buildEndgameBoard,
  ENDGAME_MODES,
  type EndgameBoardView,
  type EndgameMode,
} from "#lib/boards/endgame-board.js";
import type { SlotPins } from "#lib/boards/solver.js";
import { stygianEndgameSolver } from "#lib/boards/stygian-board.js";
import { EMOTE_PACK } from "#lib/characters/emote-pack.js";
import { characterHeadshotUrl } from "#lib/characters/emotes.js";
import {
  STYGIAN_CHEAP_CLEARS_DEFAULT_MAX_COST,
  STYGIAN_SOLVER_MODE_DEFAULT,
  type AbyssTeam,
  type Character,
  type CharacterOwned,
  type StygianTeam,
} from "#lib/definitions.js";
import type { GoalEditSources } from "#lib/server/goal-edit.js";
import type { StaticBoards } from "#lib/server/static-boards.js";
import { syncTheater } from "#lib/server/sync-theater.js";
import { parseRosterDoc, rosterOwnedFrom } from "#lib/sync/roster-doc.js";
import type { TheaterSeason } from "#lib/types/theater.js";
import {
  getCharacterCard,
  getCharacterCoop,
  getEnemyAsset,
  ownedNameIds,
} from "#lib/utils.js";

export type SyncEndgameSources = Pick<
  GoalEditSources,
  "roster" | "characters"
> & {
  boards: () => Promise<StaticBoards>;
  seasons: () => Promise<TheaterSeason[]>;
};

export type SyncEndgameRequest = {
  /** Only this board, with `pins`. Everything without it. */
  mode?: EndgameMode;
  /** By slot. Anything else in it is ignored. */
  pins?: SlotPins;
  now: Date;
  utcOffset: number;
};

type Seat = PinSeat<AbyssTeam | StygianTeam>;

/** "Dec 16, 2026". Game-server time stored as UTC; a local zone can differ. */
const dayOf = (time: string) =>
  new Date(time).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

const seatOf = (seat: Seat) => ({
  members: seat.team.members ?? [],
  missing: seat.missingCharacters,
});

function boardOf(mode: EndgameMode, view: EndgameBoardView<PinBoard<Seat>>) {
  const { slots, slotLabel, slotShort } = ENDGAME_MODES[mode];
  const { best, current, pins, alternatives, marks } = view;
  return {
    /** The player's own choices are in it. */
    changed: hasPins(pins),
    /** Some characters on it aren't owned, because no other board is full. */
    closest: current ? boardMissingCount(current) > 0 : false,
    /** Null when the roster can't fill a board. */
    slots: current
      ? slots.map((slot) => {
          const seat = seatFor(current, slot)!;
          return {
            slot,
            label: slotLabel[slot] ?? slot,
            usage: boardSlotRate(seat.team, slot),
            ...seatOf(seat),
            mark: marks[slot]?.state ?? null,
            movedIn: marks[slot]?.movedIn ?? [],
            offers: (alternatives[slot] ?? []).map((offer) => ({
              ...seatOf(seatFor(offer.board, slot)!),
              inUse: offer.inUse,
              best: offer.best,
              changes: offer.changes.map((other) => slotShort[other] ?? other),
              /** What to send to use it. Empty is the best board again. */
              pins: pinTeam(pins, slot, offer.team.team_key!, best),
            })),
          };
        })
      : null,
  };
}
type Board = ReturnType<typeof boardOf>;

/**
 * Solving can take half a second and the app asks each time it opens, so
 * solved boards are kept for as long as the data they came from.
 */
const solved = new WeakMap<object, Map<string, Board>>();
const KEPT = 300;

function solveOnce(source: object, key: string, solve: () => Board): Board {
  let kept = solved.get(source);
  if (!kept) solved.set(source, (kept = new Map()));
  let board = kept.get(key);
  if (!board) {
    board = solve();
    kept.set(key, board);
    if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
  }
  return board;
}

/**
 * The solvers drop every pin when one team isn't there, for example after the
 * usage data changed. Dropping them first reuses the best board.
 */
function usablePins(teams: (AbyssTeam | StygianTeam)[], pins: SlotPins) {
  const keys = new Set(teams.map((team) => team.team_key));
  return Object.values(pins).every((key) => keys.has(key!)) ? pins : {};
}

/** Owned teams aren't looked up: the solvers drop what the roster can't build. */
function abyssOf(
  boards: StaticBoards,
  owned: CharacterOwned[],
  asked: SlotPins,
  now: Date,
) {
  const forecast = currentAbyssForecast(
    boards.abyssForecast,
    boards.latestAbyssVersion.version_number,
    now.getTime(),
  );
  const teams = forecast?.teams ?? boards.allTeamsAbyss;
  const { buffName, openTime, ...halves } =
    forecast?.enemies ?? boards.abyssEnemies;
  const ownedNames = ownedNameIds(owned);
  const pins = usablePins(teams, asked);
  const key = [...ownedNames].sort().join() + "#" + pinsKey(pins);
  const board = solveOnce(teams, key, () =>
    boardOf(
      "abyss",
      buildEndgameBoard(
        abyssEndgameSolver({ ownedTeams: teams, allTeams: teams, ownedNames }),
        pins,
      ),
    ),
  );
  return {
    meta: [
      ...(buffName ? [buffName] : []),
      ...(openTime
        ? [`${forecast ? "Opened" : "Updated"} ${dayOf(openTime)}`]
        : []),
    ],
    predicted: forecast !== null,
    ...board,
    slots:
      board.slots?.map((seat) => ({
        ...seat,
        // Nobody has played a predicted Abyss yet.
        usage: forecast ? null : seat.usage,
        boss: null,
        chambers: halves[seat.slot as keyof typeof halves].map(
          ({ enemies }, i) => ({
            label: `12-${i + 1}`,
            enemies: enemies
              .slice(0, 3)
              .flatMap(({ name, asset }) =>
                asset ? [{ name, icon: getEnemyAsset(asset) }] : [],
              ),
          }),
        ),
      })) ?? null,
  };
}

function stygianOf(
  boards: StaticBoards,
  owned: CharacterOwned[],
  asked: SlotPins,
) {
  const { allTeamsStygian: teams, stygianSchedule: schedule } = boards;
  const pins = usablePins(teams, asked);
  const key = [...ownedNameIds(owned)].sort().join() + "#" + pinsKey(pins);
  const board = solveOnce(teams, key, () => {
    // The page's default mode, which needs no clear videos.
    const solver = stygianEndgameSolver({
      solverMode: STYGIAN_SOLVER_MODE_DEFAULT,
      maxCost: STYGIAN_CHEAP_CLEARS_DEFAULT_MAX_COST,
      owned,
      ownedTeams: teams,
      allTeams: teams,
      mapping: new Map(),
      slotEnemies: null,
      cheapStatus: "idle",
      settledRows: null,
    })!;
    return boardOf("stygian", buildEndgameBoard(solver, pins));
  });
  return {
    meta: [
      ...(schedule?.challengeName ? [schedule.challengeName] : []),
      ...(schedule?.openTime ? [`Updated ${dayOf(schedule.openTime)}`] : []),
    ],
    predicted: false,
    ...board,
    slots:
      board.slots?.map((seat) => {
        const enemy =
          boards.stygianEnemies[
            seat.slot as keyof typeof boards.stygianEnemies
          ];
        return {
          ...seat,
          chambers: [],
          boss: enemy && {
            name: enemy.enemy_name ?? seat.label,
            art: enemy.asset ? getEnemyAsset(enemy.asset) : null,
          },
        };
      }) ?? null,
  };
}

/** What to draw for each character named, by `name_id`. */
function charactersOf(
  ids: Iterable<string>,
  rows: Pick<Character, "name_id" | "name" | "element">[],
) {
  const byId = new Map(rows.map((row) => [row.name_id, row]));
  return Object.fromEntries(
    [...new Set(ids)].map((id) => {
      const row = byId.get(id);
      return [
        id,
        {
          name: row?.name ?? id,
          element: row?.element ?? null,
          icon: characterHeadshotUrl(EMOTE_PACK, id),
          /** Not every character has a card. */
          card: getCharacterCard(id),
          art: getCharacterCoop(id),
        },
      ];
    }),
  );
}

const orNull = <T>(what: string, load: () => Promise<T>): Promise<T | null> =>
  load().catch((err: unknown) => {
    console.error(`sync endgame, ${what}:`, err);
    return null;
  });

export async function syncEndgame(
  sources: SyncEndgameSources,
  userId: string,
  { mode, pins: asked = {}, now, utcOffset }: SyncEndgameRequest,
) {
  const pins = Object.fromEntries(
    (mode ? ENDGAME_MODES[mode].slots : [])
      .filter((slot) => asked[slot])
      .map((slot) => [slot, asked[slot]]),
  );
  // One that can't be loaded doesn't hide the others.
  const [doc, rows, boards, seasons] = await Promise.all([
    sources.roster.read(userId, "roster"),
    sources.characters(),
    orNull("boards", sources.boards),
    mode ? null : orNull("theater", sources.seasons),
  ]);
  if (doc.error) return { data: null, error: doc.error };

  const saved = parseRosterDoc(doc.data);
  const hasRoster = saved.length > 0;
  // As on the site: the default roster isn't the player's.
  const owned = hasRoster ? rosterOwnedFrom(rows, saved) : [];

  const board = <T>(which: EndgameMode, make: (data: StaticBoards) => T) =>
    !mode || mode === which
      ? { [which]: hasRoster && boards ? make(boards) : null }
      : {};
  const data = {
    ...(board("abyss", (b) => abyssOf(b, owned, pins, now)) as {
      abyss?: ReturnType<typeof abyssOf> | null;
    }),
    ...(board("stygian", (b) => stygianOf(b, owned, pins)) as {
      stygian?: ReturnType<typeof stygianOf> | null;
    }),
    ...(mode
      ? {}
      : { theater: seasons && syncTheater(seasons, owned, now, utcOffset) }),
  };

  const teams = [data.abyss, data.stygian].flatMap((shown) =>
    (shown?.slots ?? []).flatMap((slot) => [slot, ...slot.offers]),
  );
  const casts = (data.theater ?? []).flatMap((season) => [
    ...season.trials,
    ...season.difficulties.flatMap(({ cast }) =>
      [...cast.ready, ...cast.below].map(({ id }) => id),
    ),
  ]);
  const named = [...(seasons ?? []).flatMap(({ openers }) => openers), ...rows];
  return {
    data: {
      hasRoster,
      characters: charactersOf(
        [...teams.flatMap(({ members }) => members), ...casts],
        named,
      ),
      ...data,
    },
    error: null,
  };
}
