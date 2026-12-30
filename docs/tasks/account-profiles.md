# Plan: one game account per server

- **Status:** design only. Nothing here is built, and no migration has been written.
- **Decision it plans:** [ADR-0032](../../adr/0032-game-account-profiles.md) (Accepted)
- **Prototype:** `/dev/account-profiles` in `vite dev`, made-up data
- **Read from:** site `develop` at `8f497d6`, desktop app `develop` at `9ac1993`. Line numbers are from those commits.

## Summary

**Decided by the owner, 2026-12-23:**

- A new sign-in has one account, which is the **default** and has no server.
- Extra accounts are added under the same sign-in, and each is marked with its server. One account per server, so four at most.
- The player can change which account is the default. The default can't be deleted; they have to make another one the default first.
- A new tab opens the default. Adding a second account also asks which server the first one is on.
- Each server has its own planner goals.
- The site keeps each account's UID, once the desktop app has sent it. If a login's UID differs from the saved one, the app asks before replacing anything.
- With several accounts, each shows its in-game profile picture, sent by the desktop app. Until then it shows the server's letters. With one account, the Google or Discord picture stays.
- The desktop app reads the server from the game and syncs to that server's account by itself.

Everything per player is stored by user **and server**, as battle records already are. Existing rows get `server = 'unset'` and aren't otherwise touched.

Words used below:

- **Sign-in:** the Lightkeepers login. **Account:** one game account under it, on one server.
- **Default:** the account a new tab, browser or device opens. The player picks it.
- **First account:** the one a sign-in started with. Only old tabs and apps depend on it, and players never see the word.
- **Slot:** the browser's saved copy of a roster or goal list.
- **Old tab, old app:** a page or desktop app from before this feature.

Rules that keep accounts apart:

1. A request that names no server means the first account. It never means the default or the last one opened, because both can change.
2. An account without a server exists only on its own. Adding a second one marks it first.
3. Two accounts' data is never merged. Guest data never goes into an account without a question once there are two.
4. A site version that doesn't know about servers fails a request for one. It doesn't fall back to the first account.

## 1. What assumes one roster per account

In this section "account" is the code's word for the sign-in.

### Tables

| Table                   | Key today                                                     | Where                                                                                      | Change                                                                 |
| ----------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `user_rosters`          | unique `user_id`                                              | older than `migrations/`; `src/lib/types/database.types.ts:494-534` shows it as one-to-one | per server                                                             |
| `user_calculator_goals` | unique `user_id`                                              | same                                                                                       | per server                                                             |
| `user_achievements`     | primary key `user_id`                                         | `migrations/0007_user_achievements.sql`                                                    | per server                                                             |
| `user_audit_ignored`    | primary key `user_id`                                         | `migrations/0014_user_audit_ignored.sql`                                                   | per server                                                             |
| `user_materials`        | primary key `user_id`                                         | `migrations/0015_user_materials.sql`                                                       | per server                                                             |
| `user_battle_records`   | `(user_id, server, mode, schedule_id)`                        | `migrations/0006_battle_records.sql:8-25`                                                  | none: one account per server means the server already says whose it is |
| `user_battle_teams`     | the same plus difficulty, stage, part, team, Traveler element | `migrations/0009_battle_team_keys.sql:32-41`                                               | none, same reason                                                      |
| `battle_usage_opt_ins`  | `user_id`                                                     | `src/lib/server/account-deletion.ts:34`                                                    | stays per account: it's the person's consent                           |
| `app_keys`              | one row per computer                                          | `migrations/0010_app_keys.sql`                                                             | stays per account: one PC can play several accounts                    |

The first two tables were made before `migrations/`, so their constraint names aren't in the repo. The draft SQL looks them up instead of guessing.

### Server code

| Code                                                                                                                                          | What it assumes                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/server/account-doc.ts:115-223`                                                                                                       | Every read, insert and update filters on `user_id` only. The read at 170-183 uses `maybeSingle()`, so a second row is an error. The first save relies on the unique key to refuse a second insert (201-209). |
| `src/lib/server/user-rosters.ts:64-119`                                                                                                       | Weapon and artifact columns are read by `user_id`.                                                                                                                                                           |
| `src/lib/server/user-achievements.ts:39-77`                                                                                                   | Saves with `onConflict: "user_id"` (74). This breaks if that key goes before the code changes.                                                                                                               |
| `src/lib/server/battle-teams-store.ts:91-139, 168-183`                                                                                        | Keyed by user and server, which stays right. The team limit is counted per user (133-139) and would be shared by up to four accounts, so count it per server.                                                |
| `src/lib/server/battle-records-store.ts:31-85`                                                                                                | Grouped by user and server. No change.                                                                                                                                                                       |
| `src/lib/server/capture-upload.ts:77-182`                                                                                                     | Compares, saves and raises goals for one user.                                                                                                                                                               |
| `src/lib/server/goal-edit.ts:52-196`, `goals-write.ts:24-87`, `roster-write.ts:7-47`, `sync-characters.ts:243-248`, `sync-endgame.ts:281-291` | All take a `userId` and nothing else.                                                                                                                                                                        |
| `src/lib/server/app-key-auth.ts:13-20`                                                                                                        | A desktop key gives a user ID only.                                                                                                                                                                          |
| `src/lib/server/account-deletion.ts:27-38`                                                                                                    | Lists each table to clear. Needs `game_accounts`.                                                                                                                                                            |

Server caches are safe. They're keyed by roster contents (`cachedRosterRpc`) or hold public data.

### Routes

| Route                                                        | Used by                         | Notes                                                                                       |
| ------------------------------------------------------------ | ------------------------------- | ------------------------------------------------------------------------------------------- |
| `GET`, `POST /api/roster`                                    | site                            | `src/routes/api/roster/+server.ts:34-102`                                                   |
| `DELETE /api/roster`                                         | old tabs only                   | 104-121. Deletes by `user_id`, so it would delete **every** account's roster.               |
| `GET`, `POST`, `DELETE /api/calculator-goals`                | site; `DELETE` is old tabs only | `src/routes/api/calculator-goals/+server.ts:35-97`, same problem at 93                      |
| `GET /api/roster/weapons`, `/api/roster/artifacts`           | site                            | `weapons/+server.ts:23`, `artifacts/+server.ts:24`. The reply doesn't say whose data it is. |
| `GET /api/achievements`                                      | site                            | `+server.ts:23`                                                                             |
| `POST /api/sync/upload`                                      | app                             | `+server.ts:26-53`: roster, goals and achievements in one call                              |
| `POST /api/sync/battle-records`                              | app                             | `+server.ts:29`                                                                             |
| `GET`, `POST /api/sync/materials`                            | app                             | `POST` replaces `user_materials` by `user_id`                                               |
| `GET`, `POST /api/sync/goals`; `GET /api/sync/goals/choices` | app                             | `goals/+server.ts:27-65`, `goals/choices/+server.ts:15-28`                                  |
| `GET /api/sync/characters`, `/endgame`, `/achievements`      | app                             | `+server.ts:27`, `:28`, `:24`                                                               |
| `/api/sync/app`, `/api/sync/apps`, `/api/account-deleted`    | both                            | per account, no change                                                                      |

### Browser storage

| Key                                                           | Where                                | Change                                                                        |
| ------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------- |
| `lk:roster:<account or guest>`, `lk:goals:<account or guest>` | `src/lib/sync/synced-doc.ts:374-375` | the first account keeps this key until it has a server; others add the server |
| `charactersOwned`, `rosterOwnerUserId`, `hasSavedRoster`      | `src/lib/app/roster-sync.ts:54-56`   | moved into the first account only                                             |
| `calculatorGoals`, `calculatorGoalsRecovery`                  | `src/lib/app/goals-sync.ts:41-42`    | same                                                                          |
| `displayPreferences`, patch-notes and tip flags               | `src/lib/stores/preferences.ts:118`  | stay per browser                                                              |

### Caches and state in the page

| Code                                                                                                       | Risk when the open account changes                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/app/roster-inventory.ts:15-66`                                                                    | Weapons and artifacts are cached with no owner. A late reply for America could show under Asia unless the switch clears it.                                                                  |
| `src/lib/app/roster-sync.ts:174-190`                                                                       | The inventory refresh compares accounts, so switching servers looks like no change.                                                                                                          |
| `src/lib/app/roster-sync.ts:221-229`                                                                       | After an import, goals are raised if the **account** is unchanged. Import into A, switch to B quickly, and B's goals are raised from A's roster.                                             |
| `src/lib/app/goals-sync.ts:199-224`                                                                        | Same check, same problem.                                                                                                                                                                    |
| `src/lib/sync/draft.svelte.ts:136-149`                                                                     | A change of account drops the unsaved draft without a word.                                                                                                                                  |
| `src/lib/app/goals-draft.svelte.ts:121-184`                                                                | Staged removes and "saved" results are matched by account switch.                                                                                                                            |
| `src/routes/tools/audit/+page.svelte:239-242`, `src/routes/settings/sections/ImportSection.svelte:103-126` | "Did the account change while I waited?" checks.                                                                                                                                             |
| `src/lib/sync/synced-doc.ts:637-680`                                                                       | A reply is accepted if the account matches. A push from an inactive account is refused, because the cookie has changed. For another server under the same sign-in the cookie is still right. |
| `src/lib/sync/synced-doc.ts:277-293`                                                                       | Unsent attachments, unanswered writes and guest data still to clear are kept in memory by account. They need the server in their key, and must move with the slot when an account is marked. |
| `src/lib/sync/reconcile.ts:84-130`                                                                         | An empty account counts as untouched, and guest data is sent into it **without asking**. A newly added account looks the same.                                                               |
| `src/lib/sync/goals-doc.ts:94-127`                                                                         | Goal lists merge by joining them, silently. If two accounts' goals ever meet, they end up mixed.                                                                                             |
| `src/routes/+layout.svelte:74-90`                                                                          | The one place that tells both documents who is signed in. The open server goes here too.                                                                                                     |
| `src/lib/app/delete-account.ts:55-73`                                                                      | Turns the account's copy into the guest copy. There's only one guest slot.                                                                                                                   |

### Desktop app

| Code (companion repo)                            | What it assumes                                                                                                                          |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `src/store.rs:14-19, 71-93`                      | One key and one UID in Windows Credential Manager                                                                                        |
| `src/sync.rs:340-349`, `238-258`                 | A different UID asks a question. Yes **overwrites** the saved UID.                                                                       |
| `src/sync.rs:15-21`                              | An upload job holds the key and the body, with no destination                                                                            |
| `src/battle_sync.rs:50-56, 234-238, 273-276`     | Wins are sent for the confirmed UID only; `battle-wins.json` holds one UID                                                               |
| `app/src/snapshot.rs:104-115`                    | `inventory.json` holds one game account and is cleared for another                                                                       |
| `app/src/tracking.rs`                            | The overlay's chosen goal is one setting for the whole app                                                                               |
| `app/src/overlay.rs:301-303, 371-378`            | Goals reload when the key changes, not when the game account does                                                                        |
| `app-pages/src/main.svelte.ts:59-79` (site repo) | Pages reload on a new key or sync time. `people`, `feats`, `goals` and `endgame` keep the last answer, and endgame keeps it for an hour. |
| `src/upload.rs:114-216`, `src/goals.rs:140-169`  | Requests send no format version and no server. A 410 is shown as "the site refused the upload".                                          |
| `app/ui/main.js:5-11`                            | The question says "Uploading replaces your roster on Lightkeepers."                                                                      |

The app already knows the server from the UID (`src/battles.rs:266-274`): Americas, Europe, Asia and TW/HK/MO. It gets nothing for China.

## 2. Data model

One new table lists the accounts. The five tables that hold one row per user get a `server` column that points at it.

| Table                                      | Key today                | Key after           |
| ------------------------------------------ | ------------------------ | ------------------- |
| `game_accounts` (new)                      |                          | `(user_id, server)` |
| `user_rosters`                             | `user_id`                | `(user_id, server)` |
| `user_calculator_goals`                    | `user_id`                | `(user_id, server)` |
| `user_achievements`                        | `user_id`                | `(user_id, server)` |
| `user_audit_ignored`                       | `user_id`                | `(user_id, server)` |
| `user_materials`                           | `user_id`                | `(user_id, server)` |
| `user_battle_records`, `user_battle_teams` | already include `server` | no change           |

`game_accounts` has:

- `server`: `unset`, or America, Europe, Asia, TW/HK/MO.
- `is_default`: the account to open first. Exactly one per sign-in. Changing it moves no data.
- `first`: the account the sign-in started with. Old tabs and apps name no server, and this says which account they've always meant. It never moves. If that account is deleted, nothing takes its place, and those requests are refused.
- `uid`: the game account's UID, or null. Only the desktop app sets it. It isn't unique across sign-ins, or one person could block another by claiming their UID.
- `picture`: the number of the in-game profile picture, or null. Only the desktop app sets it.
- `id`: a random ID, new each time. If Asia is deleted and added again, a device still holding the old Asia can tell it isn't the same one.

The five tables' foreign key updates and deletes along with `game_accounts`. Marking the first account as America is one update that moves its roster, goals, achievements and ignored characters together. Their contents and revisions don't change, so open tabs can still save.

`unset` stands for "no server". A real null can't be part of a primary key, and `ON UPDATE CASCADE` doesn't follow one, so marking an account wouldn't move its roster with it.

The UID is stored as it is. It's visible to other players in the game, and a hash of a nine or ten digit number can be reversed by trying them all. Only the account's owner and their desktop app ever get it back. It's never logged or sent to analytics, and it goes when the account or sign-in is deleted. Today the site promises not to have it, so these change with it:

- `src/routes/app/+page.svelte:157` lists it under what isn't sent
- ADR-0034 and ADR-0036 say it's never stored
- `docs/sync-battle-records.md:6`, `docs/sync-upload.md` and the desktop app's README

`is_default` and `first` start on the same row but must stay separate. If old tabs followed the default, making Asia the default would send an old America tab's next save to Asia.

### Adding an account

1. If the current account has no server, ask for it, then ask for the new one's.
2. In one transaction, locked per user: mark the current account, then add the new row. The default doesn't change.

The database can't express "unset only on its own", so this transaction is the only code allowed to add a second row, and it has its own test.

### Draft SQL, step one: add (`0012`, not created)

Safe while the old site version is still running. The old keys stay, so nobody can have a second roster yet.

```sql
SET LOCAL lock_timeout = '5s';

CREATE TABLE public.game_accounts (
  user_id text NOT NULL REFERENCES public."user" (id) ON DELETE CASCADE,
  server text NOT NULL DEFAULT 'unset' CHECK (
    server IN ('unset', 'os_usa', 'os_euro', 'os_asia', 'os_cht')
  ),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  is_default boolean NOT NULL DEFAULT false,
  first boolean NOT NULL DEFAULT false,
  uid bigint CHECK (uid > 0),
  picture integer CHECK (picture > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, server),
  CHECK (first OR server <> 'unset'),
  CHECK (uid IS NULL OR server <> 'unset')
);
CREATE UNIQUE INDEX game_accounts_first_key
  ON public.game_accounts (user_id) WHERE first;
CREATE UNIQUE INDEX game_accounts_default_key
  ON public.game_accounts (user_id) WHERE is_default;

ALTER TABLE public.game_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.game_accounts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.game_accounts
  TO service_role;

INSERT INTO public.game_accounts (user_id, is_default, first)
SELECT id, true, true FROM public."user"
ON CONFLICT DO NOTHING;

-- A constant default doesn't rewrite the table, so contents and updated_at
-- (each document's revision) stay exactly as they are.
ALTER TABLE public.user_rosters
  ADD COLUMN server text NOT NULL DEFAULT 'unset';
ALTER TABLE public.user_calculator_goals
  ADD COLUMN server text NOT NULL DEFAULT 'unset';
ALTER TABLE public.user_achievements
  ADD COLUMN server text NOT NULL DEFAULT 'unset';

CREATE UNIQUE INDEX user_rosters_server_key
  ON public.user_rosters (user_id, server);
CREATE UNIQUE INDEX user_calculator_goals_server_key
  ON public.user_calculator_goals (user_id, server);
CREATE UNIQUE INDEX user_achievements_server_key
  ON public.user_achievements (user_id, server);

NOTIFY pgrst, 'reload schema';
```

### Draft SQL, step two: remove the old keys (`0013`, not created)

Only after a release whose code uses the new keys is live in production.

```sql
SET LOCAL lock_timeout = '5s';

-- Sign-ins made since step one. Nobody has a second account yet.
INSERT INTO public.game_accounts (user_id, is_default, first)
SELECT id, true, true FROM public."user"
ON CONFLICT DO NOTHING;

-- These two tables are older than migrations/, so find the old key by its
-- columns. It fails if there isn't exactly one.
DO $$
DECLARE t text; c name;
BEGIN
  FOREACH t IN ARRAY ARRAY['user_rosters', 'user_calculator_goals'] LOOP
    SELECT conname INTO STRICT c FROM pg_constraint
    WHERE conrelid = ('public.' || t)::regclass
      AND contype IN ('u', 'p')
      AND conkey = ARRAY[(
        SELECT attnum FROM pg_attribute
        WHERE attrelid = ('public.' || t)::regclass AND attname = 'user_id'
      )];
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', t, c);
  END LOOP;
END $$;

ALTER TABLE public.user_achievements
  DROP CONSTRAINT user_achievements_pkey,
  ADD PRIMARY KEY USING INDEX user_achievements_server_key;

-- Repeat for user_calculator_goals, user_achievements, user_audit_ignored and user_materials.
ALTER TABLE public.user_rosters
  ADD CONSTRAINT user_rosters_account_fk
  FOREIGN KEY (user_id, server)
  REFERENCES public.game_accounts (user_id, server)
  ON UPDATE CASCADE ON DELETE CASCADE;

NOTIFY pgrst, 'reload schema';
```

If the old rule turns out to be a plain unique index and not a constraint, the lookup stops the migration, which is the safe outcome.

### Site code

- Every function that takes a `userId` takes `{ userId, server }`. As one required object, a forgotten server is a type error.
- Today's routes (`/api/roster` and the rest) keep working and mean the first account. Named servers use `/api/accounts/<server>/roster`, `/goals`, `/roster/weapons`, `/roster/artifacts` and `/achievements`, through the same handlers. An older site version answers 404 to those. It would ignore a `?server=` parameter and save to the wrong account.
- Every reply says which server and account ID it's for, and the page drops one that isn't what it asked for. If the page asked for the unmarked account and the reply says America, another device has marked it, and the page moves its slot to America.
- A deleted account, or an ID that doesn't match, answers **410** with `code: "account_gone"`. Only that may remove anything from the browser.
- A new sign-in has no row at first. When a save fails on the foreign key and the user has no accounts, the site adds the first one and tries once more.
- Changing the default is one transaction that clears the old one and sets the new one. Deleting the default is refused with 409, in the same lock, so a delete and a change of default can't cross and leave none.
- Deleting an account also deletes its server's battle records, which have no foreign key to it. Battle uploads from old and new apps lock the account's row first, so a late one can't put them back.
- An old app's battle upload is saved while the only account has no server, as today. Once an account has a server, the upload needs an account on the server it names. Without one, it saves nothing and answers 410 with "Update the Lightkeepers Desktop App." With no server yet, the row it locks is the unset one, so the account can't be marked halfway through.
- Browser slots: an account without a server keeps today's keys. Named servers add the server to the end.

### Desktop app

The app works out the server from the UID (`src/battles.rs:266-274`). Version 2 of each `/api/sync/` route takes `v=2` and a required server. It goes by the game's login and ignores the default.

Uploads of characters and battle teams also carry the UID. The site compares it with the saved one, with the account's row locked:

- **Same:** save.
- **None saved:** save, and keep this UID.
- **Different:** save nothing and answer **409** with `code: "other_uid"` and the saved UID. The app asks. If the player says yes, it sends the upload again naming the UID it replaces. The site refuses that too if the saved UID has changed since.

The site does the check, so it works on a PC that has never synced. The app no longer needs its own saved UID.

| The game logs in to                                            | What the app does                                                                                                                                  |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| A server that has an account, with the same UID or none        | syncs to it                                                                                                                                        |
| A server with no account, when the others are marked           | adds it and syncs                                                                                                                                  |
| Any server, when the only account is empty and has no server   | marks it with that server and syncs                                                                                                                |
| Any server, when the only account has characters and no server | asks once: "Is this the account you saved on Lightkeepers?" Yes marks it and syncs. No asks which server the saved one is on, then adds this one.  |
| A server whose saved UID is different                          | asks "This isn't the America account you saved. Replace it?" and shows both UIDs. No uploads nothing. Yes replaces the characters, as it does now. |
| A server it can't tell (China, or no UID)                      | doesn't upload, and says the server isn't supported                                                                                                |

The fourth row is the only new question. That account's server is unknown, so guessing wrong would overwrite a different account's characters.

### Profile pictures

The game sends the player's own profile card once, at login. The capture library already reads the picture's number from it (`vendor/teyvatme-capture/crates/core/src/player_data.rs:2338-2370`), but the app doesn't upload it.

- Version 2 of the upload adds an optional `picture`. An upload without one keeps the saved picture, because the app may have started after the login.
- The site turns the number into an icon with a small generated list from the game's `ProfilePictureExcelConfigData` (193 pictures today). A number it doesn't know, such as one from a new patch, shows the server's letters.
- Players can't set it on the site. To change it, they change it in the game and log in with the app running.

This hasn't been tried with a real login.

## 3. Moving existing players, and undoing it

Nothing is copied or converted. Everyone's data becomes their one account, which is their default, and nothing looks different until they add a second one or connect the desktop app.

| Stage                                       | How to undo it                                                                                                   | What is lost                                        |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| After step one                              | Deploy the previous version. It ignores the new column.                                                          | nothing                                             |
| New code live, old keys still there         | Same                                                                                                             | nothing                                             |
| After step two, nobody has a second account | Go back as far as the release that uses the new keys. To go further, put the old keys back with a new migration. | nothing                                             |
| Players have second accounts                | Hide the switcher and refuse new accounts with a setting. Keep the tables.                                       | nothing; other accounts are hidden until it's fixed |
| Full removal                                | Offer players a download, wait, then a migration deletes the other accounts and restores the old keys            | everything outside the first account                |

Rolling the code back past the new-key release after step two breaks saving achievements, because the old code names a key that no longer exists. The deploy notes for step two must say this.

## 4. What happens when

| Situation                                           | What happens                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tab open on the old version**                     | It keeps reading and saving the first account, whichever one a newer tab shows. Its `DELETE` calls only touch that one.                                                                                                                                                                                         |
| **Same browser, after the first account is marked** | An old tab still uses the old slot. The new version looks there on load and brings anything unsent into the first account, through the usual conflict question.                                                                                                                                                 |
| **First account deleted, old tab still open**       | Its saves are refused and stay in that browser.                                                                                                                                                                                                                                                                 |
| **Old desktop app, one account with no server**     | Works as today.                                                                                                                                                                                                                                                                                                 |
| **Old desktop app, once that account has a server** | Reads return the first account. Roster uploads and goal edits get 410 and "Update the Lightkeepers Desktop App.", because it could be logged in to any server. Battle records name their server, so they still work for one that has an account. For any other, including a deleted one, they get the same 410. |
| **Guest**                                           | One set of data, as today. Adding an account asks them to sign in.                                                                                                                                                                                                                                              |
| **Sign-in, one account**                            | Same as today.                                                                                                                                                                                                                                                                                                  |
| **Sign-in with guest data, two or more**            | Always asks, naming the server it would go into.                                                                                                                                                                                                                                                                |
| **Two tabs**                                        | Each has its own open account, and keeps it when reloaded. A new tab opens the default.                                                                                                                                                                                                                         |
| **Two devices**                                     | Each has its own open account. The default is shared, and a change to it doesn't switch what's open. Both editing the same one works as it does now.                                                                                                                                                            |
| **Switch with unsaved changes**                     | Asks: Save and switch, Discard, or Keep editing. If saving fails, the switch doesn't happen.                                                                                                                                                                                                                    |
| **Switch while a save is being sent**               | The save finishes in its own account and updates that slot, not the open page.                                                                                                                                                                                                                                  |
| **Switch while offline**                            | Works if this browser has a copy. Otherwise it says the account couldn't load and stays put.                                                                                                                                                                                                                    |
| **Change the default**                              | Nothing moves and the open account stays open. It decides what new tabs, browsers and devices start on.                                                                                                                                                                                                         |
| **Delete the default**                              | Not offered. Another account has to be made the default first.                                                                                                                                                                                                                                                  |
| **Wrong server picked**                             | It can be changed to a free one. The roster, goals and achievements move with it. Battle records stay with the server they were fought on. The UID and picture are cleared, since they belong to the old server.                                                                                                |
| **Delete an account**                               | Any except the default. The site deletes first, then the browser clears that slot. Other devices get 410.                                                                                                                                                                                                       |
| **Down to one account again**                       | It keeps its server and is the default.                                                                                                                                                                                                                                                                         |
| **Delete the sign-in**                              | All accounts go. The browser keeps the open one's characters and goals as a guest copy, as today, and removes the others. The dialog says so.                                                                                                                                                                   |

## 5. Keeping accounts from overwriting each other

1. **One identity everywhere.** The sync engine's identity becomes user plus server. Every "did the account change?" check in section 1 compares that one value.
2. **The destination is fixed when work starts.** Saves, imports, goal raises, inventory loads and desktop uploads keep the server they started with.
3. **Replies are checked** against the server and account ID that were asked for. The inventory cache records whose it is.
4. **Guest data can't slip in.** `offerGuest` (`reconcile.ts:104`) becomes false once there are two accounts, unless the player says yes.
5. **The database refuses** a second account on one server and a save to a deleted one.

### Tests that would prove it

Main rule: **data written for one server never appears in another, in the database, in a slot or on screen.**

| Test                                                                                                      | Proves                                                                        | Break it on purpose by                      |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------- |
| `synced-doc.fuzz.test.ts` with a "switch server" step. It already gives each edit a unique token.         | The main rule, over random edits, switches, late replies and lost connections | leaving the server out of the slot key      |
| The same, with an old tab                                                                                 | Old tabs only touch the first account                                         | sending old requests to the last one opened |
| The same, with a step that marks the first account                                                        | No edit is lost or lands on another server                                    | not moving the slot                         |
| `reconcile.test.ts`: guest data and a new empty account                                                   | Never sent unasked                                                            | removing the new `offerGuest` condition     |
| `account-doc.test.ts`, one test per function, two servers with the same `updated_at`                      | Reads and writes are filtered                                                 | dropping `.eq("server")`                    |
| Import into America, switch to Asia, then let the reply arrive                                            | Asia's goals and inventory don't change                                       | comparing users only                        |
| Delete Asia, add it again, then save from a device with the old one                                       | Refused                                                                       | not checking the account ID                 |
| Change the default to Asia while an old America tab has unsaved edits                                     | They save to America                                                          | letting old requests follow the default     |
| Two requests add accounts, change the default or delete one at once                                       | One per server, exactly one default, and an unset one never beside another    | removing the lock                           |
| Migration on a throwaway Postgres: old rows, step one, **the old site's queries**, step two, the new ones | Contents and revisions are identical, and old code works between steps        | swapping the steps                          |
| Mark the first account as America on the same database                                                    | Roster, goals and achievements all move, revisions unchanged                  | removing `ON UPDATE CASCADE`                |
| Delete an account while a save is waiting                                                                 | No rows come back                                                             | removing the foreign key                    |
| Delete Asia, then send Asia battle records from an old app; the same with the upload already running      | Refused, and no rows come back                                                | skipping the account check in version 1     |
| Upload with a picture, then one without                                                                   | The picture stays, and only on that server's account                          | writing null when it's missing              |
| Upload a different UID, answer no, then yes; two PCs answer at once                                       | Nothing changes until yes, and a late yes can't replace a newer account       | comparing without the lock                  |
| New page against an old site version                                                                      | A named server fails with 404 and the first account is unchanged              | using `?server=`                            |
| Playwright: switch with unsaved changes, all three answers; two tabs on different servers                 | As in section 4                                                               | skipping the draft check                    |
| Desktop app: each row of its table, and an upload running during a login change                           | The upload goes where it started, and nothing is replaced unasked             | reading the current server when sending     |

## 6. Order of work

Each PR can be released alone. Until PR 10, players see no change. One at a time, since most of these touch synced data.

| #   | PR                                                                                                                                                            | Safe alone because                                                                   |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1   | Migration, step one                                                                                                                                           | It only adds. The old code doesn't notice.                                           |
| 2   | Site functions take a server, always the first account's. New keys, `game_accounts` in account deletion, old `DELETE` limited to the first account.           | The old keys still allow one row per user.                                           |
| 3   | Sync engine identity becomes user plus server, always the first account. Fuzz test extended.                                                                  | Storage keys and requests don't change.                                              |
| 4   | Migration, step two                                                                                                                                           | PR 2 already uses the new keys. **Must be in a later production release than PR 2.** |
| 5   | `/api/accounts` (list, add, change server, change default, delete) and `/api/accounts/<server>/…`, off unless a setting is on                                 | Unused, and off in production                                                        |
| 6   | Desktop routes version 2 (with the UID check and the optional picture), and the 410s for old uploads once a server is marked, battle records included         | Nothing is marked yet                                                                |
| 7   | Open account in the page: slots, inventory cache, guest and unsaved-changes questions                                                                         | Same setting                                                                         |
| 8   | Switcher in the avatar menu, and the list of picture icons                                                                                                    | Same setting                                                                         |
| 9   | Desktop app: version 2, sending the UID and picture, with the text about UIDs changed first, the table in section 2, handle 410, reload its pages on a switch | Works with one account. Needs PR 6 live.                                             |
| 10  | Turn the setting on                                                                                                                                           | It can be turned off again without touching data                                     |

PRs 5, 7 and 8 need Playwright as well as `pnpm check` and `pnpm test:unit`. PRs 2, 3, 6 and 7 need the sync-change checklist.

PR 9 can only mark servers once PR 10 is on. Until then it treats every player as having one account.

## 7. Steps only the owner can do

1. Accept ADR-0032 before PR 1. Done, 2026-12-24.
2. Look up the unique key names on `user_rosters` and `user_calculator_goals` in staging and production, and check they match.
3. Run `pnpm update-types` after PR 1 reaches staging and before PR 2, and again after PR 4.
4. Approve each merge to `develop`, and each release from `main`, which runs the migration on production.
5. Before PR 4: check that a backup restores, and that PR 2 is live in production.
6. Sign and publish the desktop release (PR 9).
7. Turn the feature on in production (PR 10).

## 8. What changed in ADR-0032

[ADR-0032](../../adr/0032-game-account-profiles.md) now has the rules in this plan. Its first draft allowed several accounts on one server, gave each a site-made ID that the app had to remember, and asked "add or use an existing one". One account per server removes all three. The new text adds achievements, the default account, profile pictures, and what a request without a server means.

## 9. Defaults to check

| Question             | Default                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Reloading a tab      | keeps the open account                                                                                               |
| Deleting the sign-in | the browser keeps a guest copy of the open account only                                                              |
| China servers        | not supported by the desktop app; a player can still use an account without a server by hand, if it's their only one |

## 10. The switcher

It has no page and no Settings section. Everything happens in the avatar menu, and on a phone in a sheet that opens from the account's picture beside the menu button: switch, add, change the default, change server, delete. Players with one account see one extra line, "Add game account".

The prototype at `/dev/account-profiles` shows it, with made-up data.

## 11. Biggest risks

1. **A missed "same account?" check.** The import race in section 1 is a real example. PR 3's single identity and the fuzz test are the main defence.
2. **Marking the first account.** This renames it while tabs and devices may hold unsent edits for it. This is the hardest part, and needs the most testing.
3. **Dropping the old keys in the same release as PR 2, or rolling back past it.** Saves would fail until it was fixed.
4. **Guest data entering a new empty account.** Today's rule sends it without asking.
5. **An account made by hand has no UID.** The first login on its server is taken as that account, without asking. If it's a second account on the same server, it replaces the characters entered by hand.
