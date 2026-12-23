/**
 * Imaginarium Theater for the companion app (docs/sync-endgame.md): what
 * `/tools/theater` works out for the player, as finished data.
 */
import type { CharacterOwned } from "#lib/definitions.js";
import {
  theaterReadiness,
  type TheaterDifficultyReadiness,
} from "#lib/roster/theater-readiness.js";
import {
  defaultDifficulty,
  difficultyName,
  enemyIcons,
  entrySteps,
  levelOf,
  seasonPicks,
  stageHint,
} from "#lib/roster/theater-view.js";
import type { TheaterSeason, TheaterStage } from "#lib/types/theater.js";
import { getEnemyAsset } from "#lib/utils.js";

const stageOf = ({ boss, elite, enemies, hints }: TheaterStage) => ({
  boss,
  elite,
  enemies: enemyIcons(enemies).map(({ icon, name }) => ({
    name,
    icon: getEnemyAsset(icon),
  })),
  hints: hints.map(stageHint),
});

/** Who can join and who could once leveled. Highest level first. */
function castOf(
  {
    ready,
    belowLevel,
    levelUnknown,
  }: TheaterDifficultyReadiness<CharacterOwned>,
  guests: ReadonlySet<number>,
) {
  const unknown = new Set(levelUnknown);
  const entry = (character: CharacterOwned) => ({
    id: character.name_id,
    level: unknown.has(character) ? null : levelOf(character),
    guest: guests.has(character.game_id),
  });
  const byLevel = (characters: CharacterOwned[]) =>
    characters.toSorted((a, b) => levelOf(b) - levelOf(a));
  return {
    ready: [
      ...byLevel(ready.filter((c) => !unknown.has(c))),
      ...levelUnknown,
    ].map(entry),
    below: byLevel(belowLevel).map(entry),
  };
}

/** `roster` is empty until one is saved. `utcOffset` is the player's, in hours. */
export function syncTheater(
  seasons: TheaterSeason[],
  roster: CharacterOwned[],
  now: Date,
  utcOffset: number,
) {
  return seasonPicks(seasons, now, utcOffset).map(
    ({ when, season, month, countdown }) => {
      const readiness = theaterReadiness(season, roster);
      const guests = new Set(season.guests.map((c) => c.game_id));
      const trials = season.openers.length;
      return {
        when,
        month,
        countdown,
        elements: season.elements,
        trials: season.openers.map((c) => c.name_id),
        difficulty: defaultDifficulty(readiness),
        difficulties: readiness.difficulties.map((d, i) => {
          const steps = entrySteps(readiness, d.difficulty);
          const { acts, arcana } = season.difficulties[i]!;
          return {
            difficulty: d.difficulty,
            name: difficultyName(d.difficulty),
            minLevel: d.minLevel,
            /** These count the trial characters, as the game does. */
            count: trials + d.ready.length,
            required: trials + d.required,
            limit: trials + d.limit,
            missing: d.missing,
            friendFills: d.friendFills,
            cast: castOf(d, guests),
            steps: {
              levelCount: steps.levelCount,
              levelOptions: steps.levelOptions.map((c) => ({
                id: c.name_id,
                level: levelOf(c),
              })),
              newCharacters: steps.newCharacters,
              easier: steps.easier && {
                ...steps.easier,
                name: difficultyName(steps.easier.difficulty),
              },
            },
            acts: acts.map(({ act, enemyLevel, stages }) => ({
              act,
              enemyLevel,
              stages: stages.map(stageOf),
            })),
            arcana: arcana.map(({ enemyLevel, stage, hazard }) => ({
              enemyLevel,
              hazard,
              ...stageOf(stage),
            })),
          };
        }),
      };
    },
  );
}
