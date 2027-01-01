import { readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const edgeHeader = "Cloudflare-CDN-Cache-Control";

export function setHtmlCache(
  response: Response,
  method: string,
  signedIn: boolean,
  hasSessionCookie: boolean,
) {
  const headers = response.headers;
  if (
    method !== "GET" ||
    !headers.get("content-type")?.startsWith("text/html") ||
    headers.has("cache-control") ||
    headers.has("cdn-cache-control") ||
    headers.has(edgeHeader)
  )
    return;
  if (signedIn || hasSessionCookie || headers.has("set-cookie")) {
    headers.set("Cache-Control", "private, no-store");
    return;
  }
  if (response.status !== 200) return;
  // Only Cloudflare may reuse HTML without checking. s-maxage would block stale responses.
  headers.set("Cache-Control", "no-cache");
  headers.set(edgeHeader, "max-age=300, stale-while-revalidate=3600");
}

const types = new Map([
  [".js", "text/javascript"],
  [".css", "text/css"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
  [".webp", "image/webp"],
  [".jpg", "image/jpeg"],
  [".mp4", "video/mp4"],
]);

// The Node adapter has already served current files before a request reaches this hook.
export async function retiredAsset(
  pathname: string,
  method: string,
  root = "data/immutable",
) {
  if (method !== "GET" && method !== "HEAD") return;
  const file = /^\/_app\/immutable\/((?:[\w-]+\/)*[\w-][\w.-]*)$/.exec(
    pathname,
  )?.[1];
  if (!file) return;
  const type = types.get(extname(file));
  if (!type) return;
  try {
    const data = await readFile(join(root, file));
    return new Response(method === "HEAD" ? null : data, {
      headers: {
        "Content-Type": type,
        "Content-Length": String(data.length),
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
