# Clip recorder

Films the site for the clips in a patch note: it runs a page at quarter speed, saves its frames, then draws a camera that glides, a pointer and motion blur over them.

1. Add a scene to `scenes.ts`. Use the made-up account in there, never a real one.
2. Build and start the site with test data on port 5199 (or set `CLIP_URL`). It fetches real game materials, so it needs the internet.
3. Record, then draw both cuts:

```bash
pnpm exec tsx patch-notes/recorder/record.ts planner-craft
pnpm exec tsx patch-notes/recorder/render.ts planner-craft 5.6
```

`5.6` is the second that shows the result, for people who turned animations off. Set `FFMPEG` if ffmpeg isn't on your PATH.

The files land in `patch-notes/clips/`. Keep a clip near 8 seconds and 600 KB, and look at it before you commit it.
