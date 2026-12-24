/**
 * Reading files from the asset CDN, shared by the loaders in this folder.
 * They keep their own caches and parsing; routes call them through
 * `loadFromCdn` (`cdn-proxy.ts`).
 */
import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import {
  CDN_FETCH_TIMEOUT_MS,
  fetchWithTimeout,
  withDeadline,
} from "#lib/cdn-fetch.js";

const gunzipAsync = promisify(gunzip);

/**
 * Every CDN file starts here. The deadline covers the body too, which
 * `fetchWithTimeout` alone doesn't, so a download that stalls can't hold a
 * cache fill open.
 */
export function fetchCdn(
  url: string,
  timeoutMs = CDN_FETCH_TIMEOUT_MS,
): Promise<Response> {
  return withDeadline(
    (input, init) => fetchWithTimeout(input, init, timeoutMs),
    timeoutMs,
  )(url);
}

/** The CDN says there is no such file, as opposed to failing to answer. */
export function isMissing(res: Response): boolean {
  return res.status === 404 || res.status === 410;
}

/** A file that must exist. `label` starts the error, as in "emotes CDN". */
export async function fetchCdnFile(
  url: string,
  label: string,
): Promise<Response> {
  const res = await fetchCdn(url);
  if (!res.ok) throw new Error(`${label} HTTP ${res.status}`);
  return res;
}

/** A file that may not exist: null when it doesn't. Other failures throw. */
export async function fetchOptionalCdnFile(
  url: string,
  label: string,
): Promise<Response | null> {
  const res = await fetchCdn(url);
  if (isMissing(res)) return null;
  if (!res.ok) throw new Error(`${label} HTTP ${res.status}`);
  return res;
}

/** The text of a file, gzipped or not. Throws when it is over `maxBytes`. */
export async function unzipText(
  buf: Buffer,
  maxBytes?: number,
): Promise<string> {
  const gzipped = buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  if (gzipped) {
    const text = await gunzipAsync(buf, { maxOutputLength: maxBytes });
    return text.toString("utf-8");
  }
  if (maxBytes !== undefined && buf.length > maxBytes) {
    throw new RangeError(`File is over ${maxBytes} bytes`);
  }
  return buf.toString("utf-8");
}
