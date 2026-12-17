/**
 * Construct CDN asset URLs from datamine `UI_*` icon names / kit JSON.
 *
 * Assets are synced to R2 and served from https://api.lightkeepers.moe:
 *
 *   genshin/ui/{UI_*}.webp                 — textures (portraits, skills, enemies, …)
 *   characters/{name_id}/card.webp         — TCG cards (see getCharacterCard in utils.ts)
 *   characters/tcg-cards.json              — name_ids that have a card (incl. manual Traveler)
 *   genshin/data/characters/index.json     — kit roster summary (live)
 *   genshin/data/characters/{name_id}.json — full kit per character (live)
 *   genshin/data/beta/characters/…         — CB / unreleased kits (YuanShen)
 *   genshin/data/upgrade-costs/…           — level / ascension / talent costs (live)
 *   genshin/data/beta/upgrade-costs/…      — CB costs (merged in /api/upgrade-costs)
 *   genshin/data/characters/{name_id}-{Element}.json — Traveler kits (PlayerBoy-Anemo, …)
 *   genshin/data/enemies/index.json        — enemy id → icon stem map
 *   genshin/data/abyss-forecast.json       — predicted teams for a new Abyss
 *
 * Images: scripts/sync/{equipment,namecards,character,character-kit}-images-r2.ts
 * TCG:    scripts/sync/tcg-cards-r2.ts
 * Kits:   scripts/sync/character-data-r2.ts (+ DATA_CHANNEL=beta for CB)
 * Costs:  scripts/sync/upgrade-costs-r2.ts (+ DATA_CHANNEL=beta for CB)
 *
 * Note: weapon/artifact tables are loaded via dynamic import in
 * `#lib/equipment-data.js` (not this module). Character kits live on the CDN.
 */

const CDN_BASE = "https://api.lightkeepers.moe";
const UI_PREFIX = `${CDN_BASE}/genshin/ui`;
const CHARACTERS_DATA_PREFIX = `${CDN_BASE}/genshin/data/characters`;
const BETA_CHARACTERS_DATA_PREFIX = `${CDN_BASE}/genshin/data/beta/characters`;
const UPGRADE_COSTS_DATA_PREFIX = `${CDN_BASE}/genshin/data/upgrade-costs`;
const BETA_UPGRADE_COSTS_DATA_PREFIX = `${CDN_BASE}/genshin/data/beta/upgrade-costs`;

export type CharacterKitChannel = "live" | "beta";
export type UpgradeCostsChannel = "live" | "beta";

function charactersDataPrefix(channel: CharacterKitChannel): string {
  return channel === "beta"
    ? BETA_CHARACTERS_DATA_PREFIX
    : CHARACTERS_DATA_PREFIX;
}

function uiUrl(iconName: string): string {
  const base = iconName.replace(/\.(png|webp|jpe?g)$/i, "");
  return `${UI_PREFIX}/${encodeURIComponent(base)}.webp`;
}

// ── Classification ───────────────────────────────

function isRelic(name: string): boolean {
  return name.startsWith("UI_RelicIcon");
}

function isCharacterUi(name: string): boolean {
  return (
    name.startsWith("UI_AvatarIcon") ||
    name.startsWith("UI_CoopImg") ||
    name.startsWith("UI_NameCardPic") ||
    name.startsWith("UI_Gacha_AvatarImg") ||
    name.startsWith("UI_Gacha_AvatarIcon") ||
    name.startsWith("UI_SkillIcon") ||
    name.startsWith("UI_Talent_")
  );
}

function isEnemyUi(name: string): boolean {
  return (
    name.startsWith("UI_MonsterIcon") ||
    name.startsWith("UI_Img_LeyLineChallenge") ||
    name.startsWith("UI_Monster_")
  );
}

// ── Public API ───────────────────────────────────

export function abyssForecastUrl(): string {
  return `${CDN_BASE}/genshin/data/abyss-forecast.json`;
}

/** Artifact piece icon or artifact set icon. */
export function artifactIconUrl(iconName: string | null): string | null {
  if (!iconName) return null;
  return uiUrl(iconName);
}

/**
 * miHoYo `UI_RelicIcon_{setId}_{n}` slot suffixes (not GOOD order).
 * Flower=4 is what artifact-set JSON stores as the set icon.
 */
const RELIC_SLOT_SUFFIX: Record<
  "flower" | "plume" | "sands" | "goblet" | "circlet",
  string
> = {
  goblet: "1",
  plume: "2",
  circlet: "3",
  flower: "4",
  sands: "5",
};

/**
 * Swap a set / piece relic stem to another slot (`UI_RelicIcon_15025_4` → `_2`).
 * Returns null when the name is not a numbered RelicIcon stem.
 */
export function relicIconForSlot(
  iconName: string | null | undefined,
  slot: keyof typeof RELIC_SLOT_SUFFIX,
): string | null {
  if (!iconName) return null;
  const base = iconName.replace(/\.(png|webp|jpe?g)$/i, "");
  if (!/^UI_RelicIcon_\d+_\d+$/.test(base)) return null;
  return base.replace(/_\d+$/, `_${RELIC_SLOT_SUFFIX[slot]}`);
}

/** Piece icon URL for a set's RelicIcon stem + GOOD slot. */
export function artifactPieceIconUrl(
  setIconName: string | null | undefined,
  slot: keyof typeof RELIC_SLOT_SUFFIX,
): string | null {
  const stem = relicIconForSlot(setIconName, slot);
  return stem ? artifactIconUrl(stem) : null;
}

/** Weapon icon (standard or awakened). */
export function weaponIconUrl(iconName: string | null): string | null {
  if (!iconName) return null;
  return uiUrl(iconName);
}

/** Skill / burst / NA icon (`UI_SkillIcon_*`). */
export function skillIconUrl(iconName: string | null): string | null {
  if (!iconName) return null;
  return uiUrl(iconName);
}

/** Constellation or passive talent icon (`UI_Talent_*`). */
export function talentIconUrl(iconName: string | null): string | null {
  if (!iconName) return null;
  return uiUrl(iconName);
}

/**
 * Enemy / leyline challenge icon (`UI_MonsterIcon_*`, `UI_Img_LeyLineChallenge_*`).
 * Same genshin/ui path as other textures.
 */
function enemyIconUrl(iconName: string | null): string | null {
  if (!iconName) return null;
  return uiUrl(iconName);
}

/**
 * Auto-detect the correct URL for any icon name by prefix.
 * Falls back to null for unknown prefixes.
 */
export function assetUrl(iconName: string | null): string | null {
  if (!iconName) return null;
  if (isRelic(iconName)) return artifactIconUrl(iconName);
  if (
    iconName.startsWith("UI_EquipIcon") ||
    iconName.startsWith("UI_Gacha_EquipIcon")
  )
    return weaponIconUrl(iconName);
  if (isCharacterUi(iconName)) return uiUrl(iconName);
  if (isEnemyUi(iconName)) return enemyIconUrl(iconName);
  // Unknown UI_* still lives under genshin/ui once synced.
  if (iconName.startsWith("UI_")) return uiUrl(iconName);
  return null;
}

// ── Character kit JSON (CDN-fetched, not ESM-bundled) ──

/** Full kit for one character (`{name_id}.json`). */
export function characterKitUrl(
  nameId: string,
  channel: CharacterKitChannel = "live",
): string {
  return `${charactersDataPrefix(channel)}/${encodeURIComponent(nameId)}.json`;
}

// ── Upgrade costs (CDN; planner page only) ──

export function upgradeCostsFileUrl(
  file:
    | "index.json"
    | "curves.json"
    | "materials.json"
    | "characters.json"
    | "weapons.json",
  channel: UpgradeCostsChannel = "live",
): string {
  const prefix =
    channel === "beta"
      ? BETA_UPGRADE_COSTS_DATA_PREFIX
      : UPGRADE_COSTS_DATA_PREFIX;
  return `${prefix}/${file}`;
}
