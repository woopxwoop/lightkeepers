import * as Sentry from "@sentry/sveltekit";
import { PUBLIC_SENTRY_DSN } from "$app/env/public";
import { BETTER_AUTH_URL } from "$app/env/private";
import { isLocalUrl } from "#lib/local-host.js";

// Optional — use dynamic public so builds work when PUBLIC_SENTRY_DSN is unset (e.g. Playwright CI).
// Skip init entirely in dev: `enabled: false` still installs Sentry's ESM loader hook
// (module.register → DEP0205 warning + import-in-the-middle overhead on every SSR import).
// A production build run locally is skipped too. The live server also listens on
// loopback, so its public URL tells them apart, not its address.
if (
  PUBLIC_SENTRY_DSN &&
  !import.meta.env.DEV &&
  !isLocalUrl(BETTER_AUTH_URL)
) {
  Sentry.init({
    dsn: PUBLIC_SENTRY_DSN,
    tracesSampleRate: 0.2,
    // Sentry 11 collects all of these by default; keep the old sendDefaultPii: false behaviour.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpBodies: [],
      databaseQueryData: false,
    },
  });
}
