/**
 * Where the newest Lightkeepers Desktop App installer is.
 * Source: `latest.json` in the public releases repo, which installed copies
 * also read to update themselves.
 */
import { LRUCache } from "#lib/server/cache.js";
import {
  CDN_FETCH_TIMEOUT_MS,
  fetchWithTimeout,
  withDeadline,
} from "#lib/cdn-fetch.js";

const REPO = "https://github.com/woopxwoop/lightkeepers-sync-releases";
const LATEST = `${REPO}/releases/latest/download/latest.json`;

/** For when the newest installer can't be found. */
export const RELEASES_PAGE = `${REPO}/releases/latest`;

const cache = new LRUCache<string>(1, 5 * 60 * 1000, {
  redisNamespace: "app-release",
});

/** The installer's address, refused unless it's an .exe in our releases. */
export function installerUrl(manifest: unknown): string {
  const url = (
    manifest as {
      platforms?: Record<string, { url?: unknown } | undefined>;
    } | null
  )?.platforms?.["windows-x86_64"]?.url;
  // Parsed first, so `..` in the path can't lead out of the releases.
  const parsed = typeof url === "string" ? URL.parse(url) : null;
  if (
    !parsed?.href.startsWith(`${REPO}/releases/download/`) ||
    !parsed.pathname.endsWith(".exe")
  ) {
    throw new Error("latest.json has no installer from the releases repo");
  }
  return parsed.href;
}

/** The deadline covers the body too, which `fetchWithTimeout` alone doesn't. */
export async function fetchInstaller(
  timeoutMs = CDN_FETCH_TIMEOUT_MS,
): Promise<string> {
  const res = await withDeadline(
    (input, init) => fetchWithTimeout(input, init, timeoutMs),
    timeoutMs,
  )(LATEST);
  if (!res.ok) throw new Error(`latest.json: HTTP ${res.status}`);
  return installerUrl(await res.json());
}

export function latestInstaller(): Promise<string> {
  return cache.getOrSet("latest", () => fetchInstaller());
}
