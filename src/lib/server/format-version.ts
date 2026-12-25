import { error } from "@sveltejs/kit";

/** Desktop 0.2.0 sends no version and reads format 1. */
export function requireFormatVersion(url: URL, latest: number): number {
  const values = url.searchParams.getAll("v");
  const raw = values[0] ?? "1";
  const version = Number(raw);
  if (
    values.length > 1 ||
    !/^\d+$/.test(raw) ||
    version < 1 ||
    version > latest
  )
    error(400, "Expected one positive integer v up to " + latest + ".");
  if (version < latest - 1) error(410, "Update the Lightkeepers Desktop App.");
  return version;
}
