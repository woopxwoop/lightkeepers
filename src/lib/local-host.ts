/** Is this hostname the machine itself, not the deployed site? */
export function isLocalHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]"
  );
}

/** Same check for a full URL; a missing or malformed one is not local. */
export function isLocalUrl(url: string | undefined): boolean {
  if (!url || !URL.canParse(url)) return false;
  return isLocalHost(new URL(url).hostname);
}
