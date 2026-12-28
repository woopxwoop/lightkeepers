# ADR-0038: The desktop app's pages live in the site repo

- **Status:** Accepted (2026-12-23)
- **Decider:** repo owner
- **Enforced by:** architecture test (what the pages import); a test for each
  supported format version once built

## Context

The desktop app will eventually do everything the site does. Its Svelte pages
are in the private companion repo, which can't import site code, so:

- The site has routes that only the app uses for characters, builds, endgame
  and achievements. They take about 960 lines of server code, which works out
  views the site's own pages also build for themselves.
- About 3,000 lines in the app recreate site components by hand. Goal text,
  colors and tooltips already differ, and the planner's level and talent limits
  are written twice.
- Every new page needs a PR in both repos, with its data format written out in
  the code, the docs, two example files and the app's types.

The companion is private and bundles the game's client keys
([ADR-0030](0030-companion-distribution.md)), so the two repos stay separate.
This one is public.

## Decision

**Where the code goes**

1. The app's pages move from the companion's `app/web` to `app-pages/` here,
   with their own build. They import from `#lib`, and their source is public.
2. Everything else stays in the companion: capture, uploads, keys, the window
   and its settings, the in-game overlay, the button and the resin panel.
3. The companion pins a commit of this repo as a submodule and builds the pages
   from it. They still ship inside the app. It never loads pages from the site.
4. Logic and colors are shared first, then components one at a time. A shared
   component takes its data as props, not from the site's stores or SvelteKit.
   The in-game layout can stay different.

**Data**

5. The app runs the shared code itself, including the endgame solver. It reads
   what the site already serves to everyone, such as `/api/static`, and the
   player's own saved data from plain read routes under `/api/sync/`. New pages
   don't get a route that builds their view.
6. Anything that changes saved data stays on the server: uploads and goal edits
   ([ADR-0037](0037-edit-goals-from-the-companion.md)).
7. Material counts and resin stay on the player's PC
   ([ADR-0031](0031-planner-overlay.md)). The pages never send them to the site.
   _[ADR-0045](0045-companion-sends-materials.md) (Proposed) would let the app
   send material counts. Resin still stays._
8. The Rust code fetches for the pages through one command that accepts a fixed
   list of paths. The pages never see the key.

**Format versions**

9. The app sends the data format it expects, such as `/api/static?v=1`. It is
   the version of the format, not of the app, and goes up only when a change
   would break an older app. Without `v`, public routes give the site's pages the
   latest format, and `/api/sync/` routes give version 1.
10. The site supports the current version and the one before. An older one gets
    `410`. The app then checks for an update at once and says it needs one.
11. Caches keep each version apart, on the server and in Cloudflare.

## Order of work

1. Let the open Traveler, Achievements and Endgame PRs land as they are.
2. Move the pages without changing how they look or work.
3. Add format versions and the app's answer to `410`. Both must be in the first
   public release, because an app without them can't be told to update.
4. Share the logic and colors, then components. Start with Achievements. The
   endgame boards and the full build card come last, because they depend most
   on stores and SvelteKit.
5. Switch each page to plain reads. Remove its old route once no supported app
   uses it.

## Consequences

- A page and the data it needs change in one PR here. The companion then needs
  a new pin and, for a new page, a tab and any new path.
- [ADR-0033](0033-companion-upload-format.md) still covers uploads. The read
  formats no longer need an example file in both repos once Rust stops parsing
  them. The overlay reads goals in Rust, so that one stays.
- The companion's rule that team logic belongs on the site becomes "in the site
  repo". An installed app can run an older solver until it updates, which is fine: it
  checks every four hours and installs once the game is closed.
- Characters and weapons newer than the app can lack a name or icon if those are
  built in, so the pages should read them from the site where they can.
- Solving moves from the server to the player's PC, perhaps while they play. A
  board can take half a second, so it is solved only when Endgame opens, and kept.
- The site must be live with a new format before an app that asks for it is
  released.
- Shared components can make the app bigger. Compare the built size for each one.
- The app blocks fixed `style` attributes. Nearly all of them in `lib/ui` are in
  the build card's two frames, and move to CSS before the card is shared.
- The pages' browser preview uses the companion's window page, so it needs a
  small stand-in here.
