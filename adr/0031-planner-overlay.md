# ADR-0031: The companion shows planner progress over the game

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only

## Context

The planner totals what a player's goals cost: Mora, EXP and materials. It
doesn't know what the player owns. The companion reads that from the game,
including changes while playing, but keeps only characters, weapons and
artifacts and uploads once per login ([ADR-0028](0028-sync-keys.md)). Putting
the two together shows "112 of 168" while the player farms.

## Decision

1. The companion gets an **overlay**: a frameless, click-through window on top
   of the game that **shows nothing by default**. It never injects into the game
   or sends it anything, and the tray can turn it off altogether.
2. The player chooses **starred goals** (default), **all goals** or **one goal**
   in the app. Picking up a needed material shows a small card at the
   top centre with what the player holds and needs. It fades after about three
   seconds, further pickups of the same material update it, and reaching the
   target is announced once. **F8** opens and closes the full list of unfinished
   materials, most recent pickups first. Tracked goals are combined, because
   goals that share a material would otherwise each count the same stack.
   The app window shows the same goals and materials.
3. **The site does the planner maths.** `GET /api/sync/goals`, with an app key,
   lists every saved goal so the player can choose. It totals Mora, materials
   and EXP for the chosen scope and gives each EXP item's value. It also words
   each goal and groups the materials by where to get them. It uses the
   planner's own `aggregateGoalCosts`. The app only subtracts and displays.
4. **The overlay's counts come from the app.** They update at once, without
   waiting for the site. The app also sends them to the site, less often
   ([ADR-0045](0045-companion-sends-materials.md)). Materials are matched by
   name, as characters and weapons are. The app doesn't log the counts or the
   site's answer, or save either on the PC.
5. The app asks the site again when the game starts, after each upload, and
   every few minutes so that goal edits show up.

## Order of work

1. Upload again when the roster changes during play, after it settles and only
   if the upload differs. Without this, levelling up spends materials while
   the goal still asks for them.
2. Keep material counts in the app.
3. Add the read route, and update the key's text in Settings and the lane in
   `AGENTS.md`.
4. Build the overlay. First check that it shows over the game in every display
   mode, and that it clears the game's own pickup messages.

## Consequences

- A leaked app key can read goals as well as overwrite the roster.
- The counts are complete only if the app was running at login. Changes are
  recognised by their shape, so a game patch can break some until the next
  login.
- Uploads move character goals forward, and weapon goals when the player has
  exactly one copy ([ADR-0028](0028-sync-keys.md)). With more copies, a levelled
  weapon keeps its old need until the player edits the goal.
- The companion now displays site data as well as reading and uploading. Goal
  logic stays on the site.
- Not included: counting what lower-tier materials could be crafted into.
