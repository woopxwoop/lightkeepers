# ADR-0046: A redemption code shows only while two sources agree it works

- **Status:** Accepted (2026-12-28)
- **Decider:** repo owner
- **Enforced by:** `src/lib/codes/redemption-codes.test.ts`; in the scripts
  repo, `test/codes.fuzz.test.ts` and `test/code-items.test.ts`

## Context

HoYoverse has no public list of codes. The Fandom wiki lists them with regions,
rewards and usually a last day, but doesn't test them. hoyo-codes redeems each
one on an Asia account, but knows neither regions nor ends. A third list copied
the wiki and had a wrong reward. A dead code on our page is worse than a
missing one.

## Decision

- A job in the scripts repo reads both, keeps the codes both have, and uploads
  `genshin/data/codes.json`. If either fails, the old file stays as it was. It
  never works around a refusal.
- The site reads only that file, through `getRedemptionCodes()` and `/api/codes`.
  It never calls the two sources.
- `shownCodes()` decides what a player sees, in the browser, at the current
  time: no code at or after its end, and nothing from a file 48 hours old.
- An official end time beats the wiki's day. A wiki day counts from its first
  minute in UTC+8, so a code can vanish up to a day early but not stay late.
- Codes only for America, Europe or TW/HK/Macao are left out, because nobody
  tests them.
- Rewards show only for known items in believable amounts.

## Consequences

- GitHub skips many hourly runs, so a new code takes about 3 to 7 hours to
  appear, 12 at worst.
- A code with no known end that HoYoverse stops early can show for about a day.
- If either source shuts down, codes disappear after 48 hours. Hosting
  hoyo-codes ourselves is the backup.
- A new reward item shows without rewards until someone adds it to the scripts
  repo's table. Official end times are typed in by hand too.
- A device with a wrong clock can show a code late or hide it early.
