import * as Sentry from "@sentry/sveltekit";
import { PUBLIC_SENTRY_DSN } from "$app/env/public";
import { isLocalHost } from "#lib/local-host.js";

// Optional — dynamic public so client builds succeed without PUBLIC_SENTRY_DSN.
// Never report from vite/sveltekit dev or a production build run locally
// (mirrors instrumentation.server.ts).
if (
  PUBLIC_SENTRY_DSN &&
  !import.meta.env.DEV &&
  !isLocalHost(location.hostname)
) {
  Sentry.init({
    dsn: PUBLIC_SENTRY_DSN,
    tracesSampleRate: 0.2,
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
    // Sentry 11 collects all of these by default; keep the old sendDefaultPii: false behaviour.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpBodies: [],
      databaseQueryData: false,
    },
  });

  // Replay is ~75 KB gz — keep it off the entry chunk. Fetched from Sentry's CDN
  // (pinned to the installed SDK version) after init; errors before it lands
  // simply have no replay attached. A blocked fetch must not surface as an error.
  Sentry.lazyLoadIntegration("replayIntegration")
    .then((replayIntegration) => Sentry.addIntegration(replayIntegration()))
    .catch(() => {});
}

// If you have a custom error handler, pass it to `handleErrorWithSentry`
export const handleError = Sentry.handleErrorWithSentry();
