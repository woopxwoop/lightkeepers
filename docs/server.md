# Server, accounts and operations

Read this before changing caching, rate limits, sign-in, per-user tables,
deploys, backups or asset URLs. Never-break rules are in [`AGENTS.md`](../AGENTS.md).

## Caching (`src/lib/server/cache.ts`)

- `LRUCache` — per-process L1, TTL, singleflight (not cross-worker)
- Valkey L2 when `VALKEY_URL` / `REDIS_URL` set (shared across pm2)
- `rpcCache` / `charactersCache`; keys via `buildRpcKey`
- `checkRateLimit(ip, budget)` — per-IP budgets via Valkey when configured, else in-process fallback: `api` 60/min (shared, `enforceApiRateLimit`), `publicRead` 600/min for cached public CDN JSON fetched per character (`enforcePublicReadRateLimit`; Proposed ADR-0013)
- `getClientIp` — `CF-Connecting-IP` in prod; XFF only outside production
- `serverDb` has a 20 s per-request deadline (`withDeadline` in `cdn-fetch.ts`, aborting with a final `AbortError` so postgrest-js does not re-send). Keep it: `getOrSet` coalesces callers behind one in-flight promise, so an unbounded stalled query hangs the whole route. Valkey commands are bounded the same way (1 s via `withinOr` in `server/bounded.ts`; a stall becomes a cache miss / in-process rate limit), and `LRUCache` warns on fills over 5 s with Valkey vs compute timings — check those logs first if a route stalls.

Data that is the same for every player is cached in its loader, never in the route: `static-boards.ts`, `tierlist.ts`, `character-analytics.ts`, `stygian-enemy-teams.ts`, `team-config.ts` and the other CDN loaders. Cold `/api/static` can take several seconds — don’t put it on layout SSR.

## Auth & DB security

Better Auth, Google + Discord only. Lazy `getAuth()`; `authHandle` sets `locals.user` / `locals.session`. Roster table `user_rosters` (FK to `user`, unique `user_id`) — always gate on `locals.user` and scope by session id. Account deletion goes through Better Auth's `deleteUser`, which first runs `deleteAccountRows()` (`server/account-deletion.ts`): one transaction for the app's rows and the user, so a new per-user table needs its delete added there. The `DELETE` account-doc routes only serve tabs still running older code.

**RLS:** enabled on sensitive tables with **no policies** → deny `anon`/`authenticated` via PostgREST. Access only via service-role `serverDb` and Better Auth’s `DATABASE_URL` pool. Do not add broad `USING (true)` policies. Never expose the service role to the client.

## Observability, deploy and assets

- Dead-code audit: `knip.jsonc` (run `pnpm dlx knip@5`); it treats `src/lib/types/**` as a public contract with the gitignored `scripts/` pipeline.
- Sentry hooks; Prometheus `/metrics` rejects requests with `CF-Connecting-IP` (tunnel); internal scrape OK. Compose binds app to `127.0.0.1:3000` when published. Deploy fails unless `http://127.0.0.1:3000/api/health` returns 200. Patch notes publish as the last deploy job (`publish-patch-notes.mjs`): once per note, tracked by a marker in its GitHub Release.
- Database server: `db/bootstrap.sh` reconciles prod and staging Postgres on deploy and does not touch `.env` or data volumes. Nightly dumps stay in `backups/backup.sh`. `backups/restore-check.sh` restores the newest dump into a throwaway database every Monday and checks `user` and `abyss_versions`.
- Assets: `https://api.lightkeepers.moe/genshin/ui/{UI_*}.webp`; TCG `characters/{name_id}/card.webp`; fallback `src/lib/assets/default-avatar.jpg`.
