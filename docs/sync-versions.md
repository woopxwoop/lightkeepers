# Desktop app format versions

Each route has its own data format. For example, `GET /api/sync/goals?v=1`
asks for format 1. All app routes use 1 today. Desktop 0.2.0 omits `v`,
so a missing `v` always means 1.

This applies to the app's reads and writes under `/api/sync/` and to
`GET /api/character-builds/[id]`. Only the app reads builds, even though
the route is public. The browser uses `/api/sync/apps` without a version.
`DELETE /api/sync/app` ignores `v` so any app can revoke its key.

The site serves the requested format if it's the latest or the one before it.

- **400** if `v` is empty, repeated, newer than the latest or anything other
  than a positive decimal integer.
- **410** for an older positive integer. The message is "Update the Lightkeepers
  Desktop App." Once a route reaches format 3, requests without `v` get 410 too.

## Making a breaking change

1. Raise the route's version by one. Keep the previous format working and
   drop the one before it. Include the version in any cache key for formatted data.
2. Build only the latest format, and convert it to the previous one for older
   apps. Never keep two copies of a route's logic.
3. Add an example file and a test for the new format. Update the route docs.
4. Deploy the site before releasing the app that asks for the new format.
5. Wait about two weeks before another breaking change to the same route, so that
   installed apps have time to update.
