/**
 * Client fetch for GOOD inventory slices.
 *
 * Planner / Pulls call `loadRosterWeapons()`. Character Builds calls
 * `loadRosterArtifacts()`. Not part of layout bootstrap.
 */

import { writable, type Readable } from "svelte/store";
import { CDN_FETCH_TIMEOUT_MS } from "#lib/cdn-fetch.js";
import type { InventoryArtifact, InventoryWeapon } from "#lib/definitions.js";
import {
  cloneInventoryArtifact,
  cloneInventoryWeapon,
} from "#lib/roster/roster-inventory.js";

import { parseGuestInventory } from "#lib/roster/good-import.js";
import type { SavedMaterials } from "#lib/planner/saved-materials.js";
import type { SlotStorage } from "#lib/sync/storage.js";

const guestKey = "lk:roster:guest";
const bagPrefix = "lk:inventory:guest:";
type Bag = ReturnType<typeof parseGuestInventory>;
type Import = { bag: Bag; stored: boolean };
let importing: Import | null = null;
let choosingSaved = false;

/** The two copies can have identical characters but different bags.
 * Like commit, guest resolve writes the slot before returning its promise. */
export function useSavedGuestInventory<T>(resolve: () => T): T {
  choosingSaved = true;
  try {
    return resolve();
  } finally {
    choosingSaved = false;
  }
}
let guestStorage: SlotStorage | null = null;
let stopWatching: (() => void) | undefined;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}
function bagKey(value: unknown) {
  return typeof value === "string" && value.startsWith(bagPrefix)
    ? value
    : undefined;
}

/** The rosters this tab has seen beside the bag that is stored now. */
let seen = { bag: undefined as string | undefined, rosters: new Set<string>() };
function rememberRoster(slot: Record<string, unknown>) {
  const bag = bagKey(slot.bag);
  if (seen.bag !== bag) seen = { bag, rosters: new Set() };
  seen.rosters.add(JSON.stringify(slot.data));
}
/**
 * A save that asks "which copy?" started from an older roster. If an import
 * came in between, its amounts belong to the other side of the question.
 */
function madeWithoutBag(slot: Record<string, unknown>, bag?: string) {
  if (!slot.ask) return false;
  const base = JSON.stringify(record(slot.ask).base);
  return seen.bag !== bag || !seen.rosters.has(base);
}

/**
 * What a slot write that storage refused meant to leave. This tab goes on from
 * that copy, so the bag still on disk may belong to a roster it has dropped.
 * `disk` is the slot still stored: once that changes, it is what counts.
 */
let refused: { disk: string; bag?: string; savedBag?: string } | null = null;

/** Only the guest slot on disk knows the keys. Keep them out of sync's
 * snapshots, server writes and account adoption. Gear stays lazy. */
export function guestRosterStorage(storage: SlotStorage): SlotStorage {
  function withoutKeys(key: string, value: unknown) {
    if (key !== guestKey || !value) return value;
    rememberRoster(record(value));
    const { bag, savedBag, ...slot } = record(value);
    return slot;
  }
  refused = null;
  return {
    ...storage,
    read: (key) => withoutKeys(key, storage.read(key)),
    watch: (listener) =>
      storage.watch((key, value) => listener(key, withoutKeys(key, value))),
    write(key, value) {
      if (key !== guestKey) return storage.write(key, value);
      const previous = record(storage.read(key));
      const slot = record(value);
      const disk = bagKey(previous.bag);
      const diskSaved = bagKey(previous.savedBag);
      const held = refused?.disk === JSON.stringify(previous) ? refused : null;
      const old = held ? held.bag : disk;
      const saved = held ? held.savedBag : diskSaved;
      // A device conflict puts the previously stored copy on the remote side.
      const savedBag = slot.ask ? old : undefined;
      let bag = choosingSaved ? saved : old;
      if (!Array.isArray(slot.data) || slot.data.length === 0) bag = undefined;
      const job = importing;
      const foreign = !!old && madeWithoutBag(slot, old);
      const { materials, ...gear } = parseGuestInventory(
        old && (job || foreign) ? storage.read(old) : null,
      );
      // A file without materials leaves the saved amounts as they were. The
      // side made without them gets a bag of its own, out of reach of Undo.
      const next: Bag | null = job
        ? { ...(materials && !foreign ? { materials } : {}), ...job.bag }
        : foreign
          ? gear
          : null;
      let gearStored = true;
      if (next) {
        const fresh = bagPrefix + crypto.randomUUID();
        gearStored = storage.write(fresh, next);
        // With no room for the file's gear, the amounts it left alone still stay.
        const kept = !job?.bag.materials && next.materials;
        const fits =
          gearStored || (!!kept && storage.write(fresh, { materials: kept }));
        bag = fits ? fresh : undefined;
      }
      const stored = storage.write(key, { ...slot, bag, savedBag });
      if (job) job.stored = stored && gearStored;
      // Never delete a shared "current" key after awaiting a conflict answer.
      // Only retire immutable bags dropped by this successful slot write.
      if (stored) {
        refused = null;
        for (const id of [disk, diskSaved, old, saved]) {
          if (id && id !== bag && id !== savedBag) storage.remove(id);
        }
        if (bag !== disk) version.update((n) => n + 1);
      } else {
        if (next && bag) storage.remove(bag);
        const kept = next ? (foreign ? undefined : old) : bag;
        refused = {
          disk: JSON.stringify(previous),
          bag: kept,
          savedBag: choosingSaved ? bag : savedBag,
        };
        if (kept !== disk) version.update((n) => n + 1);
      }
      if (!stored && choosingSaved && guestStorage) {
        // The answer only took effect in this tab. Leave both disk copies intact.
        setRosterInventory(parseGuestInventory(bag ? storage.read(bag) : null));
      }
      return stored;
    },
  };
}

/** Only a settled guest session may read the local bag. */
export function setInventoryAccount(
  account: string | null,
  storage: SlotStorage,
) {
  stopWatching?.();
  clearRosterInventory();
  guestStorage = account === null ? storage : null;
  stopWatching = guestStorage?.watch((key) => {
    if (key === guestKey) expireRosterInventory();
    // Another tab removed the amounts, or put them back.
    else if (key.startsWith(bagPrefix)) version.update((n) => n + 1);
  });
  version.update((n) => n + 1);
}

/** Guest commits write their slot synchronously, before returning the promise. */
export function saveGuestInventory<T>(bag: Bag, commit: () => T) {
  const job: Import = { bag, stored: false };
  importing = job;
  try {
    const result = commit();
    if (guestStorage) setRosterInventory(bag);
    return { result, gearStored: job.stored };
  } finally {
    importing = null;
  }
}

/** The key of the bag beside this tab's roster: a new one for every import. */
export function guestBag(): string | undefined {
  if (!guestStorage) return undefined;
  const slot = record(guestStorage.read(guestKey));
  return refused?.disk === JSON.stringify(slot)
    ? refused.bag
    : bagKey(slot.bag);
}

export function loadGuestMaterials(): SavedMaterials | null {
  const key = guestBag();
  if (!key) return null;
  return parseGuestInventory(guestStorage!.read(key)).materials ?? null;
}

/** Replace the amounts in the stored bag. False when that didn't work. */
export function storeGuestMaterials(materials: SavedMaterials | null): boolean {
  const key = guestBag();
  if (!key) return materials === null;
  const { materials: _old, ...gear } = parseGuestInventory(
    guestStorage!.read(key),
  );
  return guestStorage!.write(key, materials ? { ...gear, materials } : gear);
}

function restoreGuestInventory() {
  if (guestStorage && !weaponsCached && !artifactsCached) {
    const key = bagKey(record(guestStorage.read(guestKey)).bag);
    setRosterInventory(
      parseGuestInventory(key ? guestStorage.read(key) : null),
    );
  }
}

let weaponsCached: InventoryWeapon[] | null = null;
let artifactsCached: InventoryArtifact[] | null = null;
let weaponsPending: Promise<InventoryWeapon[]> | null = null;
let artifactsPending: Promise<InventoryArtifact[]> | null = null;
/** Slices this tab has asked for. Kept when a reload fails, so the next retries. */
let weaponsWanted = false;
let artifactsWanted = false;
/** Bumped on clear/seed so in-flight fetches cannot overwrite fresher state. */
let weaponsGeneration = 0;
let artifactsGeneration = 0;

const version = writable(0);
/** Changes when the slices should be loaded again (`expireRosterInventory`). */
export const rosterInventoryVersion: Readable<number> = version;

export function getRosterWeaponsCached(): InventoryWeapon[] | null {
  restoreGuestInventory();
  return weaponsCached;
}

export function getRosterArtifactsCached(): InventoryArtifact[] | null {
  restoreGuestInventory();
  return artifactsCached;
}

/** Seed slices after GOOD import (logged-in POST or logged-out memory). */
export function setRosterInventory(input: {
  weapons?: InventoryWeapon[];
  artifacts?: InventoryArtifact[];
}): void {
  if (input.weapons) {
    weaponsWanted = true;
    weaponsGeneration += 1;
    weaponsCached = input.weapons.map(cloneInventoryWeapon);
    weaponsPending = null;
  }
  if (input.artifacts) {
    artifactsWanted = true;
    artifactsGeneration += 1;
    artifactsCached = input.artifacts.map(cloneInventoryArtifact);
    artifactsPending = null;
  }
}

export function clearRosterInventory(): void {
  weaponsWanted = false;
  artifactsWanted = false;
  weaponsGeneration += 1;
  artifactsGeneration += 1;
  weaponsCached = null;
  artifactsCached = null;
  weaponsPending = null;
  artifactsPending = null;
}

/**
 * The server's copy moved (another device or a companion app saved). Drops
 * the slices and loads again any this tab had loaded or was loading, so a page
 * that loads once and reads the cache later doesn't find an empty bag.
 */
export function expireRosterInventory(): void {
  const weapons = weaponsWanted;
  const artifacts = artifactsWanted;
  clearRosterInventory();
  if (weapons) void loadRosterWeapons().catch(() => {});
  if (artifacts) void loadRosterArtifacts().catch(() => {});
  version.update((n) => n + 1);
}

async function fetchSlice<T>(
  url: string,
  key: "weapons" | "artifacts",
): Promise<{ unauthorized: true } | { unauthorized: false; rows: T[] }> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(CDN_FETCH_TIMEOUT_MS),
  });
  if (res.status === 401) return { unauthorized: true };
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as Record<string, unknown>;
  const rows = Array.isArray(data[key]) ? (data[key] as T[]) : [];
  return { unauthorized: false, rows };
}

export function loadRosterWeapons(): Promise<InventoryWeapon[]> {
  restoreGuestInventory();
  if (weaponsCached) return Promise.resolve(weaponsCached);
  if (weaponsPending) return weaponsPending;

  weaponsWanted = true;
  const generation = weaponsGeneration;
  const request = fetchSlice<InventoryWeapon>("/api/roster/weapons", "weapons")
    .then((result) => {
      if (generation !== weaponsGeneration) {
        return weaponsCached ?? weaponsPending ?? [];
      }
      if (result.unauthorized) return [];
      weaponsCached = result.rows.map(cloneInventoryWeapon);
      return weaponsCached;
    })
    .finally(() => {
      if (weaponsPending === request) weaponsPending = null;
    });

  weaponsPending = request;
  return request;
}

export function loadRosterArtifacts(): Promise<InventoryArtifact[]> {
  restoreGuestInventory();
  if (artifactsCached) return Promise.resolve(artifactsCached);
  if (artifactsPending) return artifactsPending;

  artifactsWanted = true;
  const generation = artifactsGeneration;
  const request = fetchSlice<InventoryArtifact>(
    "/api/roster/artifacts",
    "artifacts",
  )
    .then((result) => {
      if (generation !== artifactsGeneration) {
        return artifactsCached ?? artifactsPending ?? [];
      }
      if (result.unauthorized) return [];
      artifactsCached = result.rows.map(cloneInventoryArtifact);
      return artifactsCached;
    })
    .finally(() => {
      if (artifactsPending === request) artifactsPending = null;
    });

  artifactsPending = request;
  return request;
}
