/**
 * Shared API rate-limit enforcement.
 *
 * Wraps the getClientIp → checkRateLimit → 429 sequence so routes cannot
 * forget the trusted-proxy address or the fail-open behavior for requests
 * without a reliable client identity.
 */

import { error } from "@sveltejs/kit";
import {
  checkRateLimit,
  getClientIp,
  type RateBudget,
} from "#lib/server/cache.js";

const RATE_LIMIT_MESSAGE = "Too many requests — please wait a moment.";

type RateLimitEvent = {
  request: Request;
  getClientAddress?: () => string;
};

async function enforce(event: RateLimitEvent, budget: RateBudget): Promise<void> {
  const ip = getClientIp(event.request, event.getClientAddress);
  if (!(await checkRateLimit(ip, budget))) {
    throw error(429, RATE_LIMIT_MESSAGE);
  }
}

/** Throws 429 when the caller is over the shared 60/min/IP budget. */
export function enforceApiRateLimit(event: RateLimitEvent): Promise<void> {
  return enforce(event, "api");
}

/**
 * Throws 429 when the caller is over the public-read budget (600/min/IP):
 * cached public CDN JSON fetched once per character (ADR-0013).
 */
export function enforcePublicReadRateLimit(
  event: RateLimitEvent,
): Promise<void> {
  return enforce(event, "publicRead");
}
