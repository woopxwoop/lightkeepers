/** Reads a wish history file of either kind we take. */
import { parsePaimonFile } from "#lib/pulls/paimon-import.js";
import type { Pull, PullBatch } from "#lib/pulls/pull.js";
import {
  MAX_UIGF_FILE_BYTES,
  parseUigfText,
  TOO_LARGE,
  type ItemLookup,
} from "#lib/pulls/uigf-import.js";
import { isZip } from "#lib/pulls/xlsx.js";

export type WishFile =
  | { ok: true; accounts: PullBatch[] }
  /** The file doesn't say whose pulls these are. */
  | { ok: true; pulls: Pull[] }
  | { ok: false; message: string };

/** Refuses huge files before loading them. */
export async function readWishFile(
  file: Pick<File, "size" | "arrayBuffer">,
  lookup: ItemLookup,
): Promise<WishFile> {
  if (file.size > MAX_UIGF_FILE_BYTES) return TOO_LARGE;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (isZip(bytes)) return await parsePaimonFile(bytes, lookup);
    return parseUigfText(new TextDecoder().decode(bytes), lookup);
  } catch {
    return { ok: false, message: "Could not read this file." };
  }
}
