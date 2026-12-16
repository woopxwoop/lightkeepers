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
4. Merge to `main`. Once the deploy is live, its last job (`publish-patch-notes.mjs`) creates a GitHub Release and posts to Discord (requires the `DISCORD_PATCH_WEBHOOK_URL` secret).

Each note is posted once. Editing it later edits the same Discord message. Notes from before this setup only update their release. Don't rename a published file or delete its release: either one posts it again.

If the job fails because it can't tell whether Discord got the message, check the channel and re-run the job for the exact steps. `GITHUB_REPOSITORY=woopxwoop/lightkeepers node publish-patch-notes.mjs --dry-run` shows what would happen without posting.

The website reads these files at `/patch-notes`.
