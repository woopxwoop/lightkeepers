/**
 * The characters a player ignores in the Build Audit, as a synced document:
 * a sorted list of `name_id`s. Ids the player doesn't own stay in the list.
 *
 * Merge: each character on its own, so two devices' changes are both kept and
 * nothing is ever asked.
 */

import { defineSyncedDocSpec } from "#lib/sync/synced-doc.js";

export type IgnoredDoc = string[];

/** Untrusted stored or server JSON → sorted, unique ids. */
export function parseIgnored(raw: unknown): IgnoredDoc {
  if (!Array.isArray(raw)) return [];
  const ids = raw.filter(
    (id): id is string => typeof id === "string" && id.length > 0,
  );
  return [...new Set(ids)].sort();
}

/** `ignored` with one character added or taken out. */
export function withIgnored(
  ignored: IgnoredDoc,
  nameId: string,
  on: boolean,
): IgnoredDoc {
  const rest = ignored.filter((id) => id !== nameId);
  return on ? parseIgnored([...rest, nameId]) : rest;
}

/** The side that changed a character since `base` wins; no base: keep all. */
export function mergeIgnored(
  base: IgnoredDoc | null,
  local: IgnoredDoc,
  remote: IgnoredDoc,
): IgnoredDoc {
  const before = new Set(base ?? []);
  const here = new Set(local);
  const there = new Set(remote);
  return parseIgnored(
    [...local, ...remote].filter((id) =>
      before.has(id) ? here.has(id) && there.has(id) : true,
    ),
  );
}

export const ignoredDocSpec = defineSyncedDocSpec<IgnoredDoc>({
  key: "audit-ignored",
  endpoint: "/api/audit-ignored",
  field: "ignored",
  schemaVersion: 1,
  empty: () => [],
  parse: parseIgnored,
  toWire: (doc) => doc,
  fromWire: parseIgnored,
  equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  merge: mergeIgnored,
});
