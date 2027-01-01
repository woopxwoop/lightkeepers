/**
 * Server-side gcsim character build summary from CDN (cached).
 * Source: `sim/characters/{GoodKey}.json.gz` (synced by gcsim-r2).
 * Aggregate index: `sim/characters.json.gz` via {@link getCharacterIndexFile}.
 *
 * Concurrent misses share one request (kit-style inflight map). Definitive
 * absences (404/410/empty body) are cached as null; transport / 5xx failures
 * stay uncached so the next request retries.
 */
import type {
  BuildSummary,
  CharacterIndex,
  CharacterIndexFile,
  CharacterLiquidSubstats,
  CharacterStatRank,
} from "#lib/types/investment.js";
import {
  getSimCharacterSummaryUrl,
  getSimCharactersIndexUrl,
} from "#lib/utils.js";
import { LRUCache } from "#lib/server/cache.js";
import { fetchCdn, isMissing, unzipText } from "#lib/server/cdn-file.js";
import { withBuilds } from "#lib/server/build-summaries.js";
import { emptySummary, withGameBuild } from "#lib/server/game-builds.js";
import { TALENT_GUIDES, withTalentGuide } from "#lib/server/talent-guides.js";
import { WEAPON_GUIDES, withWeaponGuide } from "#lib/server/weapon-guides.js";

const summaryCache = new LRUCache<CharacterIndex | null>(200, 15 * 60 * 1000);
const summaryInflight = new Map<string, Promise<CharacterIndex | null>>();
const indexCache = new LRUCache<CharacterIndexFile>(1, 15 * 60 * 1000, {
  redisNamespace: "character-index",
});

const EMPTY_LIQUID: CharacterLiquidSubstats = {
  teams: 0,
  configs: 0,
  mean: {},
  ranked: [],
};

function cancelUpstreamBody(res: Response): void {
  try {
    void res.body?.cancel()?.catch(() => {
      /* ignore async cancel failures; preserve original error path */
    });
  } catch {
    /* ignore sync cancel failures; preserve original error path */
  }
}

/** No sim/guide body — merge tombstone, not a stale-but-present summary. */
function isSummaryTombstone(
  summary: CharacterIndex | null | undefined,
): boolean {
  if (!summary || summary.upToDate !== false) return false;
  return !Array.isArray(summary.weapons);
}

function asNonNegativeSafeInt(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (!Number.isSafeInteger(value) || value < 0) return null;
  return value;
}

function asStatRanks(value: unknown): CharacterStatRank[] {
  if (!Array.isArray(value)) return [];
  const out: CharacterStatRank[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const key = (entry as { key?: unknown }).key;
    const teams = asNonNegativeSafeInt((entry as { teams?: unknown }).teams);
    if (typeof key !== "string" || !key) continue;
    if (teams == null) continue;
    out.push({ key, teams });
  }
  return out;
}

function asLiquidRanks(value: unknown): CharacterLiquidSubstats["ranked"] {
  if (!Array.isArray(value)) return [];
  const out: CharacterLiquidSubstats["ranked"] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const key = (entry as { key?: unknown }).key;
    const mean = (entry as { mean?: unknown }).mean;
    if (typeof key !== "string" || !key) continue;
    if (typeof mean !== "number" || !Number.isFinite(mean)) continue;
    out.push({ key, mean });
  }
  return out;
}

/** Mean bag: nonempty keys → finite numbers only; arrays / junk → {}. */
function asLiquidMean(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!key) continue;
    if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
    out[key] = raw;
  }
  return out;
}

/** Fill missing legacy main_stats / liquid shapes so Builds UI can iterate safely. */
function normalizeCharacterSummary<T extends CharacterIndex | BuildSummary>(
  summary: T,
): T {
  const mains =
    summary.main_stats && typeof summary.main_stats === "object"
      ? summary.main_stats
      : null;
  const liquid = summary.substat_rolls_liquid;

  return {
    ...summary,
    main_stats: {
      sands: asStatRanks(mains?.sands),
      goblet: asStatRanks(mains?.goblet),
      circlet: asStatRanks(mains?.circlet),
    },
    substat_rolls_liquid:
      !liquid || typeof liquid !== "object"
        ? {
            ...EMPTY_LIQUID,
            mean: {},
            ranked: [],
          }
        : {
            teams: asNonNegativeSafeInt(liquid.teams) ?? 0,
            configs: asNonNegativeSafeInt(liquid.configs) ?? 0,
            mean: asLiquidMean(liquid.mean),
            ranked: asLiquidRanks(liquid.ranked),
          },
  };
}

/** The separate builds that hold numbers; the guides name them (ADR-0051). */
function normalizeBuilds(value: unknown): BuildSummary[] {
  return (Array.isArray(value) ? value : [])
    .filter(
      (build) =>
        typeof build?.id === "string" &&
        Array.isArray(build.weapons) &&
        Array.isArray(build.sets),
    )
    .map(normalizeCharacterSummary<BuildSummary>);
}

/**
 * Drop merge tombstones. Stale-but-present summaries (`upToDate: false` with
 * a body, e.g. Yae after a kit buff) are returned so the UI can hide numbers.
 * Legacy CDN rows get empty main_stats / liquid defaults before Builds reads.
 */
export function liveCharacterSummary(
  summary: CharacterIndex | null | undefined,
): CharacterIndex | null {
  if (!summary || isSummaryTombstone(summary)) return null;
  const live = normalizeCharacterSummary(summary);
  return summary.builds
    ? { ...live, builds: normalizeBuilds(summary.builds) }
    : live;
}

/** Our sims, the game's own picks and our guides. Null without any of them. */
export async function getCharacterSummary(
  goodKey: string,
): Promise<CharacterIndex | null> {
  return withOurData(goodKey, await getSimSummary(goodKey));
}

async function getSimSummary(goodKey: string): Promise<CharacterIndex | null> {
  if (!goodKey) return null;

  const cached = summaryCache.get(goodKey);
  if (cached !== undefined) return cached;

  const inflight = summaryInflight.get(goodKey);
  if (inflight) return inflight;

  const pending = loadSummaryFromCdn(goodKey).finally(() => {
    summaryInflight.delete(goodKey);
  });
  summaryInflight.set(goodKey, pending);
  return pending;
}

async function loadSummaryFromCdn(
  goodKey: string,
): Promise<CharacterIndex | null> {
  const res = await fetchCdn(getSimCharacterSummaryUrl(goodKey));

  if (isMissing(res)) {
    summaryCache.set(goodKey, null);
    return null;
  }
  if (!res.ok) {
    cancelUpstreamBody(res);
    throw new Error(
      `character summary ${goodKey} unavailable: HTTP ${res.status}`,
    );
  }

  // Empty successful responses (204 / empty 200) are definitive absences.
  if (res.status === 204) {
    summaryCache.set(goodKey, null);
    return null;
  }
  const raw = await res.text();
  if (!raw.trim()) {
    summaryCache.set(goodKey, null);
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`character summary ${goodKey}: invalid JSON`);
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`character summary ${goodKey}: invalid payload`);
  }

  const summary = liveCharacterSummary(parsed as CharacterIndex);
  summaryCache.set(goodKey, summary);
  return summary;
}

/**
 * Normalize the aggregate `characters.json` map: drop tombstones, fill legacy
 * shapes, skip malformed rows.
 */
export function normalizeCharacterIndexFile(
  raw: CharacterIndexFile,
): CharacterIndexFile {
  const characters: Record<string, CharacterIndex> = {};
  const source =
    raw?.characters &&
    typeof raw.characters === "object" &&
    !Array.isArray(raw.characters)
      ? raw.characters
      : {};
  for (const [key, entry] of Object.entries(source)) {
    if (!key || !entry || typeof entry !== "object") continue;
    const live = liveCharacterSummary({ ...entry, key: entry.key || key });
    if (!live) continue;
    characters[key] = live;
  }
  return {
    characters,
    ...(raw.impact_tiers ? { impact_tiers: raw.impact_tiers } : {}),
  };
}

async function fetchCharacterIndexFile(): Promise<CharacterIndexFile> {
  const res = await fetchCdn(getSimCharactersIndexUrl());
  if (!res.ok) {
    cancelUpstreamBody(res);
    throw new Error(`character index CDN HTTP ${res.status}`);
  }
  const text = await unzipText(Buffer.from(await res.arrayBuffer()));
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("character index: invalid JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("character index: invalid payload");
  }
  return normalizeCharacterIndexFile(parsed as CharacterIndexFile);
}

/**
 * A sim summary, or none, with the game's picks and our guides added. A talent
 * guide is enough for a summary of its own (ADR-0048), and so is a weapon guide.
 */
function withOurData(
  goodKey: string,
  summary: CharacterIndex | null,
): CharacterIndex | null {
  const hasGuide = TALENT_GUIDES.has(goodKey) || WEAPON_GUIDES.has(goodKey);
  const base = summary ?? (hasGuide ? emptySummary(goodKey) : null);
  return withBuilds(
    goodKey,
    withWeaponGuide(
      goodKey,
      withTalentGuide(goodKey, withGameBuild(goodKey, base)),
    ),
  );
}

/** Every character the audit can grade: simmed, or with a talent guide. */
export function gradedSummaries(
  simmed: Readonly<Record<string, CharacterIndex>>,
): Record<string, CharacterIndex> {
  const keys = new Set([...Object.keys(simmed), ...TALENT_GUIDES.keys()]);
  return Object.fromEntries(
    [...keys].flatMap((key) => {
      const summary = withOurData(key, simmed[key] ?? null);
      return summary ? [[key, summary]] : [];
    }),
  );
}

const loadIndexFile = () =>
  indexCache.getOrSet("character-index", fetchCharacterIndexFile);

/** `getCharacterSummary` for every character, from one CDN pull. */
export async function getCharacterSummaries(): Promise<
  (goodKey: string) => CharacterIndex | null
> {
  const { characters } = await loadIndexFile();
  return (goodKey) => withOurData(goodKey, characters[goodKey] ?? null);
}

/**
 * One CDN pull for all Builds summaries (Audit / account grading). Characters
 * without sims need a talent guide to be in it: the game's picks can pass
 * gear, not fail it, so alone they have nothing to grade against.
 */
export async function getCharacterIndexFile(): Promise<CharacterIndexFile> {
  const file = await loadIndexFile();
  return { ...file, characters: gradedSummaries(file.characters) };
}
