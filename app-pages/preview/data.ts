/** Made-up data for `pnpm app:dev`. Nothing the app builds from imports this folder. */
import type { Builds, Character, Characters, Element, Progress } from "../src/characters.ts";
import type { Answer, Endgame, Picks } from "../src/endgame/endgame.ts";
import type { Chain } from "#lib/planner/crafting.js";
import type { Group, LiveGoal } from "../src/live.ts";
import builds from "./builds.json";
import answer from "./endgame.json";

export const BUILDS = builds as unknown as Record<string, Builds>;

const CDN = "https://api.lightkeepers.moe/genshin/";
const P = "Polearm", S = "Sword", C = "Claymore", B = "Bow", K = "Catalyst";
/** Id, name, element, weapon, stars, emote and level. Level 0 isn't owned. */
const PEOPLE: [string, string, Element | null, string, number, string, number][] = [
  ["Nahida", "Nahida", "Dendro", K, 5, "e19003", 90],
  ["Shougun", "Raiden Shogun", "Electro", P, 5, "e9003", 90],
  ["Zhongli", "Zhongli", "Geo", P, 5, "e12009", 90],
  ["Kazuha", "Kaedehara Kazuha", "Anemo", S, 5, "e16006", 90],
  ["Hutao", "Hu Tao", "Pyro", P, 5, "e5004", 90],
  ["Yelan", "Yelan", "Hydro", B, 5, "e49014", 90],
  ["Neuvillette", "Neuvillette", "Hydro", K, 5, "e26014", 90],
  ["Bennett", "Bennett", "Pyro", S, 4, "e20013", 80],
  ["Furina", "Furina", "Hydro", S, 5, "e28003", 80],
  ["Xingqiu", "Xingqiu", "Hydro", S, 4, "e14013", 80],
  ["Xiangling", "Xiangling", "Pyro", P, 4, "e38014", 80],
  ["Fischl", "Fischl", "Electro", B, 4, "e16016", 80],
  ["Sucrose", "Sucrose", "Anemo", K, 4, "e4012", 80],
  ["Ayaka", "Kamisato Ayaka", "Cryo", S, 5, "e29012", 80],
  ["Ganyu", "Ganyu", "Cryo", B, 5, "e4006", 80],
  ["Cyno", "Cyno", "Electro", P, 5, "e24014", 80],
  ["Mavuika", "Mavuika", "Pyro", C, 5, "e36010", 80],
  ["Citlali", "Citlali", "Cryo", K, 5, "e36005", 80],
  ["Xilonen", "Xilonen", "Geo", S, 5, "e36003", 80],
  ["Escoffier", "Escoffier", "Cryo", P, 5, "e41002", 70],
  ["SkirkNew", "Skirk", "Cryo", S, 5, "e42002", 70],
  ["Venti", "Venti", "Anemo", B, 5, "e14012", 70],
  ["PlayerBoy", "Traveler", null, S, 5, "e1013", 70],
  ["Yae", "Yae Miko", "Electro", K, 5, "e13012", 60],
  ["Albedo", "Albedo", "Geo", S, 5, "e4004", 60],
  ["Shinobu", "Kuki Shinobu", "Electro", S, 4, "e32016", 50],
  ["Barbara", "Barbara", "Hydro", K, 4, "e7011", 40],
  ["Noel", "Noelle", "Geo", C, 4, "e27014", 40],
  ["Diona", "Diona", "Cryo", B, 4, "e31015", 20],
  ["Arlecchino", "Arlecchino", "Pyro", P, 5, "e32001", 0],
  ["Clorinde", "Clorinde", "Electro", S, 5, "e33003", 0],
  ["Navia", "Navia", "Geo", C, 5, "e29003", 0],
  ["Mualani", "Mualani", "Hydro", K, 5, "e35004", 0],
  ["Nilou", "Nilou", "Hydro", S, 5, "e18007", 0],
  ["Kinich", "Kinich", "Dendro", C, 5, "e35010", 0],
  ["Emilie", "Emilie", "Dendro", P, 5, "e34004", 0],
  ["Chiori", "Chiori", "Geo", S, 5, "e31003", 0],
  ["Wriothesley", "Wriothesley", "Cryo", K, 5, "e27006", 0],
  ["Chevreuse", "Chevreuse", "Pyro", P, 4, "e29008", 0],
  ["Faruzan", "Faruzan", "Anemo", B, 4, "e23014", 0],
  ["Collei", "Collei", "Dendro", B, 4, "e17005", 0],
];
const stat = (name: string, icon: string, text: string) => ({ name, icon: `${CDN}ui/${icon}.webp`, text });
const RATE = (text: string) => stat("CRIT Rate", "critrate", text);
const DAMAGE = (text: string) => stat("CRIT DMG", "critdmg", text);
const ENERGY = (text: string) => stat("Energy Recharge", "er", text);
const HP = (text: string) => stat("HP%", "hp", text);
const FLAT = (text: string) => stat("HP", "hp_base", text);
const STATS = [
  FLAT("36,412"),
  stat("ATK", "atk_base", "1,012"),
  stat("DEF", "def_base", "834"),
  stat("Elemental Mastery", "em", "42"),
  RATE("68.4%"),
  DAMAGE("171.6%"),
  ENERGY("189.8%"),
  stat("Hydro DMG Bonus", "hydro", "46.6%"),
];
/** The set, its icon number and how many pieces, filling the slots in order. */
function pieces(...sets: [string, number, number][]): Progress["artifacts"] {
  const set = sets.flatMap(([name, id, count]) => Array.from({ length: count }, () => ({ name, id })));
  return ([
    ["flower", 4, FLAT("4780"), [RATE("10.5%"), DAMAGE("14.0%"), ENERGY("5.8%"), HP("9.9%")]],
    ["plume", 2, stat("ATK", "atk_base", "311"), [RATE("7.0%"), DAMAGE("21.0%"), HP("4.7%"), FLAT("508")]],
    ["sands", 5, ENERGY("51.8%"), [RATE("9.3%"), DAMAGE("12.4%"), HP("14.0%"), stat("DEF", "def_base", "23")]],
    ["goblet", 1, HP("46.6%"), [RATE("3.5%"), DAMAGE("26.4%"), ENERGY("11.0%"), stat("Elemental Mastery", "em", "42")]],
    ["circlet", 3, RATE("31.1%"), [DAMAGE("19.4%"), HP("5.3%"), ENERGY("6.5%"), FLAT("269")]],
  ] as const).flatMap(([slot, icon, main, substats], i) => {
    const worn = set[i];
    return worn
      ? { slot, set: worn.name, icon: `${CDN}ui/UI_RelicIcon_${worn.id}_${icon}.webp`, rarity: 5, level: 20, main, substats: [...substats] }
      : [];
  });
}
const SUGGESTED: Record<string, string> = {
  Furina: "Lv 80/80 → 80/90, 1/6/8 → 1/8/9",
  "PlayerBoy-Pyro": "Lv 70/80 → 80/90, 1/1/1 → 1/9/9",
};

/** The worn build of someone with several. Cyno wears nothing that says. */
const WORN: Record<string, string> = { Shougun: "burst" };

export function characters(hasRoster: boolean): Characters {
  return {
    hasRoster,
    characters: PEOPLE.map(([id, name, element, weaponType, rarity, emote, level]): Character => {
      const owned = hasRoster && level > 0;
      const elements = element ? [element] : (["Pyro", "Hydro", "Anemo", "Electro", "Dendro", "Geo"] as const);
      return {
        id,
        name,
        element,
        weaponType,
        rarity,
        beta: false,
        icon: `${CDN}emotes/w128/${emote}.webp`,
        splash: element ? `${CDN}ui/UI_Gacha_AvatarImg_${id}.webp` : `${CDN}ui/UI_CoopImg_${id}.webp`,
        art: `${CDN}ui/UI_CoopImg_${id}.webp`,
        owned,
        progress: owned
          ? {
              level,
              ascension: [20, 40, 50, 60, 70, 80, 90].findIndex((cap) => level <= cap),
              constellation: element ? 2 : null,
              talents: element ? { normal: 1, skill: 6, burst: 8 } : null,
              elements: element
                ? []
                : [
                    { element: "Pyro", selected: true, constellation: 6, talents: { normal: 1, skill: 9, burst: 10 } },
                    { element: "Geo", selected: false, constellation: 3, talents: { normal: 2, skill: 6, burst: 6 } },
                  ],
              weapon: {
                name: "Favonius Sword",
                icon: `${CDN}ui/UI_EquipIcon_Sword_Zephyrus_Awaken.webp`,
                rarity: 4,
                level: 90,
                maxLevel: 90,
                refinement: 5,
                stats: [stat("ATK", "atk_base", "454"), ENERGY("61.3%")],
              },
              stats: element ? STATS : STATS.slice(0, 7),
              artifacts:
                id === "PlayerBoy"
                  ? pieces(["Golden Troupe", 15032, 2], ["Emblem of Severed Fate", 15020, 2])
                  : pieces(["Golden Troupe", 15032, 4], ["Emblem of Severed Fate", 15020, 1]),
              sets:
                id === "PlayerBoy"
                  ? [
                      { name: "Golden Troupe", icon: `${CDN}ui/UI_RelicIcon_15032_4.webp`, count: 2 },
                      { name: "Emblem of Severed Fate", icon: `${CDN}ui/UI_RelicIcon_15020_4.webp`, count: 2 },
                    ]
                  : [{ name: "Golden Troupe", icon: `${CDN}ui/UI_RelicIcon_15032_4.webp`, count: 4 }],
            }
          : null,
        goals: elements.map((element) => {
          const item = elements.length > 1 ? `${id}-${element}` : id;
          return { item, element, suggested: SUGGESTED[item] ?? null, ...(owned && WORN[item] ? { build: WORN[item] } : {}) };
        }),
      };
    }),
  };
}

const start = { level: 80, ascension: 5, talents: { normal: 1, skill: 6, burst: 8 } };
export const goalFor = (id: string, item: string): LiveGoal => {
  const [, name = item, , , , emote] = PEOPLE.find(([id]) => id === item.split("-")[0]) ?? [];
  return {
    id,
    name,
    kind: "character",
    item,
    starred: true,
    summary: SUGGESTED[item] ?? "Lv 80/80 → 90/90",
    icon: `${CDN}emotes/w128/${emote}.webp`,
    start,
    target: { level: 80, ascension: 6, talents: { normal: 1, skill: 8, burst: 9 } },
  };
};

const material = (name: string, id: number, held: number, needed: number) => ({
  id: `material/${id}`,
  name,
  icon: `${CDN}ui/UI_ItemIcon_${id}.webp`,
  held,
  needed,
});
export const GROUPS: Group[] = [
  {
    kind: "domain",
    name: "Pale Forgotten Glory",
    days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    rows: [material("Guide to Equity", 104339, 4, 21), material("Philosophies of Equity", 104340, 2, 12)],
  },
  {
    kind: "weekly",
    name: "All-Devouring Narwhal",
    icon: `${CDN}ui/UI_MonsterIcon_Ptahur_Devourer.webp`,
    days: null,
    rows: [material("Lightless Silk String", 113054, 1, 4)],
  },
  {
    kind: "boss",
    name: "Tenebrous Papilla",
    icon: `${CDN}ui/UI_MonsterIcon_TheAbyss_Dendrite.webp`,
    days: null,
    rows: [material("Ensnaring Gaze", 113067, 0, 46)],
  },
  { kind: "enemy", name: "Whopperflower", icon: `${CDN}ui/UI_MonsterIcon_Mimik_Ice.webp`, days: null, rows: [
    material("Whopperflower Nectar", 112038, 1284, 36),
    material("Shimmering Nectar", 112039, 40, 96),
    material("Energy Nectar", 112040, 12, 64),
  ] },
  // As an older site sends it, without a portrait.
  { kind: "enemy", name: "Clockwork Meka", days: null, rows: [material("Meshing Gear", 112083, 20, 36)] },
  { kind: "other", name: "Sweet Flower", days: null, rows: [material("Sweet Flower", 100058, 12, 168)] },
  { kind: "exp", name: "Mora", days: null, rows: [{ ...material("Mora", 202, 1_250_000, 2_100_000) }] },
];

const rank = (id: number, held: number, needed = 0) => ({ id: `material/${id}`, held, needed });
export const CHAINS: Chain[] = [
  [rank(104338, 64), rank(104339, 4, 21), rank(104340, 2, 12)],
  [rank(112038, 1284, 36), rank(112039, 40, 96), rank(112040, 12, 64)],
];

const ENDGAME = answer as Endgame;

/** The site's answer. A pick only puts that team in, where the site would also move the others. */
export function endgame(hasRoster: boolean, picks: Picks | null): Answer {
  const { characters, abyss, stygian, theater } = ENDGAME;
  if (!hasRoster) return { hasRoster, characters, abyss: null, stygian: null, theater };
  if (!picks) return ENDGAME;
  const { mode, pins } = picks;
  const board = structuredClone(ENDGAME[mode]!);
  for (const slot of board.slots!) {
    const pick = slot.offers.find((offer) => offer.pins[slot.slot] && offer.pins[slot.slot] === pins[slot.slot]);
    if (!pick) continue;
    slot.movedIn = pick.members.filter((id) => !slot.members.includes(id));
    slot.members = pick.members;
    slot.mark = "pick";
    for (const offer of slot.offers) offer.inUse = offer === pick;
    board.changed = true;
  }
  return { hasRoster, characters, [mode]: board };
}
