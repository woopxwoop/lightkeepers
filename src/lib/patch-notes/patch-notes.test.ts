import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { prng } from "../testing/prng.ts";
import {
  isPatchNoteFilename,
  parsePatchNoteMarkdown,
  patchNoteClips,
  patchNoteParts,
  renderPatchNoteBody,
  slugFromFilename,
  withoutClips,
} from "./patch-notes.ts";

const SAMPLE = `---
title: Roster sync hotfix & patch notes
date: 2026-08-11
summary: Logged-in roster saves were rejecting valid uploads.
---

## Roster sync hotfix

Saves now send only \`name_id\` and \`isOwned\`.

## Patch notes

- the **Patch notes** page
- *Discord* announcements

See [the site](https://lightkeepers.moe/patch-notes).
`;

describe("patch notes", () => {
  it("slugFromFilename strips path and extension", () => {
    assert.equal(
      slugFromFilename("patch-notes/2026-08-11-roster-hotfix.md"),
      "2026-08-11-roster-hotfix",
    );
  });

  it("isPatchNoteFilename requires dated note files", () => {
    assert.equal(isPatchNoteFilename("2026-08-11-roster-hotfix.md"), true);
    assert.equal(isPatchNoteFilename("README.md"), false);
  });

  it("parsePatchNoteMarkdown reads frontmatter and body", () => {
    const note = parsePatchNoteMarkdown(
      "2026-08-11-roster-hotfix-and-patch-notes.md",
      SAMPLE,
    );
    assert.equal(note.slug, "2026-08-11-roster-hotfix-and-patch-notes");
    assert.equal(note.title, "Roster sync hotfix & patch notes");
    assert.equal(note.date, "2026-08-11");
    assert.match(note.body, /Roster sync hotfix/);
  });

  it("parsePatchNoteMarkdown accepts valid calendar dates", () => {
    const leap = parsePatchNoteMarkdown(
      "2024-02-29-leap.md",
      SAMPLE.replace("date: 2026-08-11", "date: 2024-02-29"),
    );
    assert.equal(leap.date, "2024-02-29");
  });

  it("parsePatchNoteMarkdown rejects calendar-invalid dates", () => {
    for (const bad of [
      "2026-02-31",
      "2026-99-99",
      "2026-00-10",
      "2026-13-01",
    ]) {
      assert.throws(
        () =>
          parsePatchNoteMarkdown(
            "bad.md",
            SAMPLE.replace("date: 2026-08-11", `date: ${bad}`),
          ),
        /valid YYYY-MM-DD/,
      );
    }
  });

  it("renderPatchNoteBody emits trusted HTML", () => {
    const html = renderPatchNoteBody(
      parsePatchNoteMarkdown("x.md", SAMPLE).body,
    );
    assert.match(html, /<h2>Roster sync hotfix<\/h2>/);
    assert.match(html, /<code>name_id<\/code>/);
    assert.match(html, /<strong>Patch notes<\/strong>/);
    assert.match(html, /<em>Discord<\/em>/);
    assert.match(html, /<a href="https:\/\/lightkeepers\.moe\/patch-notes"/);
    assert.match(html, /<ul>/);
  });

  it("renderPatchNoteBody supports ordered lists", () => {
    const html = renderPatchNoteBody(
      "Do this:\n1. First step\n2. Second step\n\nDone.",
    );
    assert.match(html, /<ol>/);
    assert.doesNotMatch(html, /<ol start=/);
    assert.match(html, /<li>First step<\/li>/);
    assert.match(html, /<li>Second step<\/li>/);
    assert.match(html, /<p>Done\.<\/p>/);
  });

  it("renderPatchNoteBody emits ol start when the first marker is not 1", () => {
    const html = renderPatchNoteBody("3. Third\n4. Fourth");
    assert.match(html, /<ol start="3">/);
    assert.match(html, /<li>Third<\/li>/);
    assert.match(html, /<li>Fourth<\/li>/);
  });
});

describe("clips in patch notes", () => {
  it("reads a clip's file, title and text, with other words for phones", () => {
    const body =
      'Before\n\n![One](a-1.mp4 "It\'s here.")\n\n![Two](b.mp4 "At the top. | In the menu.")\nAfter';
    assert.deepEqual(patchNoteParts(body), [
      "Before",
      { name: "a-1", title: "One", text: "It's here.", phoneText: undefined },
      {
        name: "b",
        title: "Two",
        text: "At the top.",
        phoneText: "In the menu.",
      },
      "After",
    ]);
  });

  it("rejects a clip line it can't read", () => {
    assert.throws(() => patchNoteParts('![One](a.gif "Text")'), /bad clip/);
    assert.throws(() => patchNoteParts("![One](a.mp4)"), /bad clip/);
  });

  // The rule: adding clips to a note changes nothing about its words.
  it("gives back the exact words of any note, wherever its clips are", () => {
    const words = [
      "## Heading",
      "A [link](https://example.com) and **bold**.",
      "- one\n- two",
      "Two\nlines",
      "1. first",
    ];
    for (let seed = 0; seed < 500; seed++) {
      const { int } = prng(seed);
      const note = Array.from({ length: 1 + int(6) }, () => words[int(5)]!);
      const mixed: string[] = [];
      let clips = 0;
      const maybeClip = () => {
        while (int(3) === 0) mixed.push(`![T](c${clips++}.mp4 "Text")`);
      };
      maybeClip();
      for (const block of note) {
        mixed.push(block);
        maybeClip();
      }
      const body = mixed.join("\n\n");
      assert.equal(withoutClips(body), note.join("\n\n"), `seed ${seed}`);
      assert.deepEqual(
        patchNoteClips(body).map((clip) => clip.name),
        Array.from({ length: clips }, (_, i) => `c${i}`),
        `seed ${seed}`,
      );
    }
  });

  it("every published note's clips have all their files", () => {
    const dir = new URL("../../../patch-notes/", import.meta.url);
    for (const file of readdirSync(dir).filter(isPatchNoteFilename)) {
      const raw = readFileSync(new URL(file, dir), "utf8");
      const { body } = parsePatchNoteMarkdown(file, raw);
      const clips = patchNoteClips(body);
      if (!clips.length) assert.equal(withoutClips(body), body);
      for (const { name } of clips)
        for (const cut of ["wide", "phone"])
          for (const end of [".mp4", ".webp", "-result.webp"]) {
            const path = `clips/${name}-${cut}${end}`;
            assert.ok(existsSync(new URL(path, dir)), `${file}: no ${path}`);
          }
    }
  });
});
