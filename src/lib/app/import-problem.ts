/**
 * What an import couldn't save, for as long as the player hasn't seen to it.
 *
 * An import can finish long after its file was chosen: after "which copy?", a
 * retry or a later Save, on any page. So the failure is kept here instead of in
 * the import section, which shows it when open. Elsewhere the layout does.
 */
import { writable } from "svelte/store";

/** Without the full stop, or empty. */
export const importProblem = writable("");

export const IMPORT_NOT_STORED =
  "Your import couldn't be saved in this browser";

/** `omitted`: the attached fields the server didn't store. */
export function problemOf(omitted: readonly string[]): string {
  const parts = ["weapons", "artifacts", "materials"].filter((part) =>
    omitted.includes(part),
  );
  if (parts.length === 0) return "";
  const last = parts.pop()!;
  const names = parts.length ? `${parts.join(", ")} and ${last}` : last;
  return `${names[0]!.toUpperCase()}${names.slice(1)} weren't saved`;
}
