/**
 * src/hooks.server.ts
 */

import { sequence, type Handle } from "@sveltejs/kit/hooks";
import { handleErrorWithSentry, sentryHandle } from "@sentry/sveltekit";
import {
  metricRouteLabel,
  metrics,
  shouldRecordHttpMetric,
} from "#lib/server/metrics.js";
import { getAuth } from "#lib/server/auth.js";

const metricsHandle: Handle = async ({ event, resolve }) => {
  const start = Date.now();
  const response = await resolve(event);

  if (shouldRecordHttpMetric(event.url.pathname)) {
    metrics.recordRequest({
      path: metricRouteLabel(event.route.id),
      method: event.request.method,
      status: response.status,
      durationMs: Date.now() - start,
    });
  }

  return response;
};

const SKIP_AUTH_PREFIXES = ["/_app/", "/favicon"];
const SKIP_AUTH_PATHS = new Set(["/metrics", "/api/health"]);
const SESSION_COOKIE = "better-auth.session_token";

const authHandle: Handle = async ({ event, resolve }) => {
  const { pathname } = event.url;
  if (
    SKIP_AUTH_PATHS.has(pathname) ||
    SKIP_AUTH_PREFIXES.some((p) => pathname.startsWith(p))
  ) {
    event.locals.user = null;
    event.locals.session = null;
    return resolve(event);
  }

  // Anonymous traffic: skip DB session lookup when no auth cookie is present.
  const cookie = event.request.headers.get("cookie") ?? "";
  const hasSessionCookie = cookie.includes(SESSION_COOKIE);

  if (!hasSessionCookie) {
    event.locals.user = null;
    event.locals.session = null;
  } else {
    try {
      const session = await getAuth().api.getSession({
        headers: event.request.headers,
      });
      event.locals.user = session?.user ?? null;
      event.locals.session = session?.session ?? null;
    } catch (err) {
      console.error("authHandle: getSession failed", err);
      event.locals.user = null;
      event.locals.session = null;
    }
  }

  const response = await resolve(event);

  // A 410 can be cached by default, even after a route changes formats.
  if (
    (response.status === 400 || response.status === 410) &&
    (pathname.startsWith("/api/sync/") ||
      pathname.startsWith("/api/character-builds/"))
  ) {
    response.headers.set("Cache-Control", "no-store");
  }

  // Cache anonymous HTML pages at the CDN edge.
  // Cloudflare respects s-maxage for HTML when no session cookie is present.
  // Logged-in users get uncached responses (private, no-cache below).
  //
  // Only check for the Better Auth session cookie — anonymous users with
  // unrelated cookies (analytics, consent banners) should still get edge caching.
  if (
    !event.locals.user &&
    event.request.method === "GET" &&
    response.headers.get("content-type")?.startsWith("text/html") &&
    !hasSessionCookie &&
    !response.headers.has("set-cookie") &&
    !response.headers.has("cache-control")
  ) {
    response.headers.set(
      "Cache-Control",
      "public, s-maxage=300, stale-while-revalidate=60",
    );
  }

  return response;
};

export const handle = sequence(sentryHandle(), authHandle, metricsHandle);
export const handleError = handleErrorWithSentry();
