# ADR-0030: Distribute the companion app

- **Status:** Proposed
- **Decider:** repo owner
- **Enforced by:** review only

## Context

The companion lives in the private `woopxwoop/lightkeepers-companion` repo. A
2026-12-20 code review confirmed that it reads a Genshin login from network
traffic and uploads the account with an app key ([ADR-0028](0028-sync-keys.md)).
It uses `teyvat.me-capture`, an MIT-licensed library that grew out of irminsul,
as a pinned, unmodified git submodule.

The library's `THIRD_PARTY_NOTICES.md` excludes three bundled client key files
(one JSON file of about 60 KB and two PEM files of about 1.7 KB each, 63.6 KB
total, compiled into both programs) and a roughly 205 KB database built from
HoYoverse game data (a pinned decode of the public Dimbreath dump plus
client-decoded tables) from its MIT licence. The keys cannot be fetched at run
time or trimmed away. For the database, the review estimated 2 to 5 days each
for downloading from the Dimbreath dump at run time or trimming the database,
and weeks for reading the user's installed client.

HoYoverse's terms do not allow third-party tools. Running the companion puts
the player's account at risk. The installer includes the library's `LICENSE`
and `THIRD_PARTY_NOTICES.md` but omits the separate pktmon and mhy-kcp licences.
The notices also omit BSD-3-Clause, MPL-2.0, Apache-2.0, Zlib and Unicode-3.0
components in the dependency tree.

## Decision

1. Share the companion with users. Its README and installer explain in plain
   words that the app reads network traffic, uploads account roster data to
   Lightkeepers, and is unofficial and unaffiliated with HoYoverse, whose terms
   do not allow third-party tools, so players use it at their own risk. The app
   window and the site's app page (`/app`) carry a short warning: unofficial,
   third-party tools are not allowed, use at your own risk.
2. Carry the client keys as-is, without edits or any claim that we license
   them. The owner's judgement is to follow irminsul, auto-artifactarium and
   teyvat.me-capture, which ship the same client keys in public repositories
   and carried them over from one another. The owner has seen no crackdown or
   bans on those tools. This is the owner's judgement and is offered without
   legal advice.
3. Before any public release, correct the data notice and ship every required
   licence and notice in the installer, including a generated third-party
   inventory for the full dependency tree and the vendored pktmon and mhy-kcp
   licences. The owner reviews the release.
4. Track run-time game data downloads and database trimming separately as
   optional work. This decision leaves both options open.
5. The owner may consult a lawyer before a public release at their discretion.

## Consequences

- The keys and game data remain unlicensed by HoYoverse. The owner's past
  observations offer no guarantee against enforcement. Players may be banned,
  and HoYoverse could object at any time. The site is linked to a tool that
  breaks the game's terms. A release can be withdrawn.
- The app only reads traffic and uploads. Import, goal and team logic stays on
  the site. Uploads replace the whole roster. There is no HoYoLAB integration.
