# ADR-0013: Separate rate budget for cached public reads

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only (`RATE_BUDGETS` in `src/lib/server/cache.ts`)

## Context

Every rate-limited API route shared one budget of 60 requests per minute per
IP. `/api/character-kit/[nameId]` and `/api/character-summary/[key]` serve
cached public CDN JSON, but pages fetch them once per character: the gallery
prefetches on hover, the character drawer loads both files, and audit and
roster rows load kit icons as they scroll into view. Browsing one page used up
the shared 60 within a minute (112 such requests in one dev session), after
which the drawer showed "Couldn't load this character" and the expensive
routes (teams, near-miss, roster) were locked out too. In production
Cloudflare answers most repeats from cache, so this mostly bit first visits
and local dev, where nothing sits in front of the app.

## Decision

Rate limits are per-IP **budgets**, counted separately:

- `api`, 60/min: the shared budget for routes that query the database or
  compute (`enforceApiRateLimit`). Its Valkey key is unchanged.
- `publicRead`, 600/min: read-only public CDN JSON that is cached server-side
  and fetched once per character (`enforcePublicReadRateLimit`). Today that is
  character kits and Builds summaries.

A route joins `publicRead` only if it is a GET of cached public data with no
per-user work behind it. Anything else stays on `api`.

Clients that fetch per character must not retry in a loop: a failed load is
remembered briefly, and a drawer retries at most once after a 429.

## Consequences

- One page view can load every character it shows without starving the
  routes that cost real work.
- An abusive client can make ten times more cached reads per minute; each is
  an L1/Valkey hit, so the cost stays small.
- Adding a budget is a code change in one place (`RATE_BUDGETS`), so the list
  stays short and reviewable.
