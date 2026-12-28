/**
 * Client fetch for GOOD inventory slices.
 *
 * Planner / Pulls call `loadRosterWeapons()`. Character Builds calls
 * `loadRosterArtifacts()`. Not part of layout bootstrap.
 */

import { writable, type Readable } from "svelte/store";
import type { InventoryArtifact, InventoryWeapon } from "#lib/definitions.js";
import {
  cloneInventoryArtifact,
  cloneInventoryWeapon,
} from "#lib/roster/roster-inventory.js";

import { parseGuestInventory } from "#lib/roster/good-import.js";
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

/** Only the guest slot on disk knows the keys. Keep them out of sync's
 * snapshots, server writes and account adoption. Gear stays lazy. */
export function guestRosterStorage(storage: SlotStorage): SlotStorage {
  function withoutKeys(key: string, value: unknown) {
    if (key !== guestKey || !value) return value;
    const { bag, savedBag, ...slot } = record(value);
    return slot;
  }
  return {
    ...storage,
    read: (key) => withoutKeys(key, storage.read(key)),
    watch: (listener) =>
      storage.watch((key, value) => listener(key, withoutKeys(key, value))),
    write(key, value) {
      if (key !== guestKey) return storage.write(key, value);
      const previous = record(storage.read(key));
      const slot = record(value);
      const old = bagKey(previous.bag);
      const saved = bagKey(previous.savedBag);
      // A device conflict puts the previously stored copy on the remote side.
      const savedBag = slot.ask ? old : undefined;
      let bag = choosingSaved ? saved : old;
      if (!Array.isArray(slot.data) || slot.data.length === 0) bag = undefined;
      const job = importing;
      if (job) {
        const fresh = bagPrefix + crypto.randomUUID();
        bag = storage.write(fresh, job.bag) ? fresh : undefined;
      }
      const stored = storage.write(key, { ...slot, bag, savedBag });
      if (job) job.stored = stored && !!bag;
      // Never delete a shared "current" key after awaiting a conflict answer.
      // Only retire immutable bags dropped by this successful slot write.
      if (stored) {
        for (const id of [old, saved]) {
          if (id && id !== bag && id !== savedBag) storage.remove(id);
        }
      } else if (job && bag) storage.remove(bag);
      else if (choosingSaved && guestStorage) {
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
  const res = await fetch(url);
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
