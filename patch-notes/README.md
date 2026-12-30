# Patch notes

Markdown in this folder is the **source of truth** for Lightkeepers updates.

## UI

Popup + pages sit on **true black** (`--background-color` / page base), not `--background-mid`.

**Do not use yellow/gold (`--accent-1`) text on black** — it reads murky. Use cream (`--foreground-color` / `--foreground-mid`) for labels on black. Gold is fine as a solid fill (e.g. primary button with dark label text), not as yellow-on-black type.

## Authoring

1. Add `YYYY-MM-DD-short-slug.md` (see existing files).
2. Frontmatter:

```yaml
---
title: Short title
date: 2026-08-11
summary: One-line blurb for the index, Discord embed, and GitHub Release.
---
```

3. Body is GitHub-flavored markdown (headings, lists, links, bold/italic).
4. Optional clips (ADR-0047), each as its own paragraph under the text it shows:

```markdown
![Craft spare materials](planner-craft.mp4 "One switch counts the lower tiers you could craft up.")
```

They play in the note and in the popup, with that title and sentence. For other words on a phone, write `"Sentence | Phone sentence"`. Each clip needs six files in `clips/`: `planner-craft-wide` and `planner-craft-phone`, each as `.mp4`, `.webp` (first frame) and `-result.webp` (for reduced motion). [`recorder/`](recorder/README.md) makes them.

5. Merge to `main`. Once the deploy is live, its last job (`publish-patch-notes.mjs`) creates a GitHub Release and posts to Discord (requires the `DISCORD_PATCH_WEBHOOK_URL` secret).

Each note is posted once. Its clips (desktop cuts, 20 MiB each at most) are attached to the Discord message. Editing it later edits the same message and keeps the clips it has; a clip you change, add or remove later only changes on the site. Notes from before this setup only update their release. Don't rename a published file or delete its release: either one posts it again.

If the job fails because it can't tell whether Discord got the message, check the channel and re-run the job for the exact steps. `GITHUB_REPOSITORY=woopxwoop/lightkeepers node publish-patch-notes.mjs --dry-run` shows what would happen without posting.

The website reads these files at `/patch-notes`.
