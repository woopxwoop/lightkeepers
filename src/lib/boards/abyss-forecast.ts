import type { AbyssForecast } from "#lib/types/abyss-forecast.js";

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null;
const isStrings = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((s) => typeof s === "string");
const isTextOrNull = (v: unknown) => v === null || typeof v === "string";

function isChamber(v: unknown): boolean {
  return (
    isObject(v) &&
    Array.isArray(v.enemies) &&
    v.enemies.every(
      (e) => isObject(e) && typeof e.name === "string" && isTextOrNull(e.asset),
    )
  );
}

function isTeam(v: unknown): boolean {
  return (
    isObject(v) &&
    typeof v.team_key === "string" &&
    isStrings(v.members) &&
    v.members.length > 0 &&
    isStrings(v.members_names) &&
    [v.field_1_rate, v.field_2_rate, v.usage_rate, v.usage_total].every(
      Number.isFinite,
    )
  );
}

/** The file's contents, or null unless every field the Abyss page reads is usable. */
export function parseAbyssForecast(data: unknown): AbyssForecast | null {
  if (!isObject(data) || !isObject(data.enemies)) return null;
  const { top, bottom, buffName, openTime } = data.enemies;
  const valid =
    Number.isInteger(data.afterVersion) &&
    typeof data.closeTime === "string" &&
    typeof openTime === "string" &&
    isTextOrNull(buffName) &&
    [top, bottom].every(
      (half) => Array.isArray(half) && half.every(isChamber),
    ) &&
    Array.isArray(data.teams) &&
    data.teams.length > 0 &&
    data.teams.every(isTeam);
  return valid ? (data as AbyssForecast) : null;
}

/**
 * True until the forecast's Abyss closes or a newer version has real data.
 * It may not be open yet, so a loaded tab can switch to it on time.
 * Malformed dates compare false, so the forecast stays hidden.
 */
export function isAbyssForecastUsable(
  forecast: AbyssForecast,
  latestVersion: number,
  now: number,
): boolean {
  return (
    latestVersion === forecast.afterVersion &&
    now < Date.parse(forecast.closeTime)
  );
}

/** When the forecast next has to appear or disappear, or null if never. */
export function nextAbyssForecastChange(
  forecast: AbyssForecast | null,
  now: number,
): number | null {
  if (!forecast) return null;
  const times = [forecast.enemies.openTime ?? "", forecast.closeTime];
  return times.map((t) => Date.parse(t)).find((t) => t > now) ?? null;
}

/** The forecast to show now: usable, and its Abyss has opened. */
export function currentAbyssForecast(
  forecast: AbyssForecast | null,
  latestVersion: number,
  now: number,
): AbyssForecast | null {
  if (!forecast || !isAbyssForecastUsable(forecast, latestVersion, now)) {
    return null;
  }
  const opens = Date.parse(forecast.enemies.openTime ?? "");
  return now >= opens ? forecast : null;
}
