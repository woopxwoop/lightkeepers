/**
 * Stygian Onslaught seasons, from the game's `LeyLineChallengeExcelConfigData`.
 * Add new seasons with each game version: uploads skip a season missing here,
 * and the companion sends it again later.
 */
import type { GameServer } from "#lib/boards/battle-chronicle.js";
import { serverTime } from "#lib/boards/server-time.js";

type Season = {
  /** Game version it started in. */
  version: string;
  /** Seasons change at 10:00 server time. */
  opens: string;
  closes: string;
  /** In the game's fight order, by `BOSSES` key. */
  bosses: [string, string, string];
};

const SEASONS: Record<string, Season> = {
  "5269001": {
    version: "5.7",
    opens: "2025-06-25",
    closes: "2025-08-06",
    bosses: ["Narcissusborn", "LavaTitan", "DragonCollar"],
  },
  "5269002": {
    version: "5.8",
    opens: "2025-08-06",
    closes: "2025-09-17",
    bosses: ["Dendrite", "TortoiseElectric", "Tenoyollotzin"],
  },
  "5269003": {
    version: "6.0",
    opens: "2025-09-17",
    closes: "2025-10-29",
    bosses: [
      "GargoyleFafnir",
      "HermitCrabMatureElite",
      "OprichnikLanceArquebusRodya",
    ],
  },
  "5269004": {
    version: "6.1",
    opens: "2025-10-29",
    closes: "2025-12-10",
    bosses: ["HerraFrost01", "WildHuntMaleSigurd", "FatuusEscadronIce"],
  },
  "5269005": {
    version: "6.2",
    opens: "2025-12-10",
    closes: "2026-01-21",
    bosses: ["Archdeacon", "Natsaurus_Shamansaurus_Normal", "Gravitas"],
  },
  "5269006": {
    version: "6.3",
    opens: "2026-01-21",
    closes: "2026-03-04",
    bosses: ["LloigorPrimo", "OprichnikLanceArquebusRodya", "HermitCrabPrimo"],
  },
  "5269007": {
    version: "6.4",
    opens: "2026-03-04",
    closes: "2026-04-15",
    bosses: ["MandragoraElite", "Gastrobot01", "DragonCollar"],
  },
  "5269008": {
    version: "6.5",
    opens: "2026-04-15",
    closes: "2026-05-27",
    bosses: ["MagbeastGecko", "Dendrite", "HerraFrost01"],
  },
  "5269009": {
    version: "6.6",
    opens: "2026-05-27",
    closes: "2026-07-08",
    bosses: ["Magbeast_Steppenwolf", "Narcissusborn", "Watcher_Primo"],
  },
  "5269010": {
    version: "6.7",
    opens: "2026-07-08",
    closes: "2026-08-19",
    bosses: ["Monitor_02", "LloigorPrimo", "DragonClaw"],
  },
  "5269011": {
    version: "7.0",
    opens: "2026-08-19",
    closes: "2026-09-30",
    bosses: ["Chimera_Manticore", "Fatuus_Escadron_Wind", "Gastrobot01"],
  },
  "5269012": {
    version: "7.1",
    opens: "2026-09-30",
    closes: "2026-11-11",
    bosses: [
      "Karzelek_Tsereteli_01",
      "DragonCollar",
      "Snegurochka_Contessa_02",
    ],
  },
  "5269013": {
    version: "7.2",
    opens: "2026-11-11",
    closes: "2026-12-23",
    bosses: ["VolkodlakWhale", "HermitCrabPrimo", "MagbeastGecko"],
  },
  "5269014": {
    version: "7.3",
    opens: "2026-12-23",
    closes: "2027-02-03",
    bosses: [
      "Chimera_Starlutra",
      "Snegurochka_Contessa_02",
      "Magbeast_Steppenwolf",
    ],
  },
};

/** Names by picture, `UI_Img_LeyLineChallenge_{key}`. */
const BOSSES: Record<string, string> = {
  Archdeacon: "Iniquitous Baptist",
  Chimera_Manticore: "Chimeric Winged Lion",
  Chimera_Starlutra: "Chimeric Shellspinner",
  Dendrite: "Tenebrous Papilla",
  DragonClaw: "Secret Source Automaton",
  DragonCollar: "Secret Source Automaton",
  FatuusEscadronIce: "Veteran Frost Operative",
  Fatuus_Escadron_Wind: "Veteran Wind Operative",
  GargoyleFafnir: "Aeonblight Drake",
  Gastrobot01: "Knuckle Duckle",
  Gravitas: "Experimental Field Generator",
  HermitCrabMatureElite: "Rock Crab",
  HermitCrabPrimo: "Emperor of Fire and Iron",
  HerraFrost01: "Frostnight Herra",
  Karzelek_Tsereteli_01: "Domovoy Sculptor",
  LavaTitan: "Lava Dragon Statue",
  LloigorPrimo: "Lord of the Hidden Depths",
  MagbeastGecko: "Radiant Moongecko",
  Magbeast_Steppenwolf: "Glacial Wolf",
  MandragoraElite: "Hexadecatonic Mandragora",
  Monitor_02: "Pioneer Secret Source Control Array",
  Narcissusborn: "Hydro Tulpa",
  Natsaurus_Shamansaurus_Normal: "Iktomisaurus",
  OprichnikLanceArquebusRodya: "Fireblade Shock Trooper",
  Snegurochka_Contessa_02: "Guardian Blade of Drifting Snow",
  Tenoyollotzin: "Pipilpan Idol",
  TortoiseElectric: "Tent Tortoise",
  VolkodlakWhale: "Wavebinder",
  Watcher_Primo: "The Open-Eyed",
  WildHuntMaleSigurd: "Lightkeeper",
};

export type StygianBoss = { name: string; icon: string };

export type StygianSeason = {
  version: string;
  /** ISO times on that server. */
  opens: string;
  closes: string;
  /** One per fight, in order. */
  bosses: StygianBoss[];
};

/** Undefined when the season isn't known. */
export function stygianSeason(
  scheduleId: string,
  server: GameServer,
): StygianSeason | undefined {
  if (!Object.hasOwn(SEASONS, scheduleId)) return;
  const { version, opens, closes, bosses } = SEASONS[scheduleId]!;
  return {
    version,
    opens: serverTime(`${opens}T10:00:00`, server),
    closes: serverTime(`${closes}T10:00:00`, server),
    bosses: bosses.map((key) => ({
      name: BOSSES[key]!,
      icon: `UI_Img_LeyLineChallenge_${key}`,
    })),
  };
}

export const stygianSeasonIds = Object.keys(SEASONS);

/** ISO time the season ends on that server, or undefined if it isn't known. */
export function stygianSeasonCloses(
  scheduleId: string,
  server: GameServer,
): string | undefined {
  return stygianSeason(scheduleId, server)?.closes;
}
