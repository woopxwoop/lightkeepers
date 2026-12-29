import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  clipReader,
  discordClient,
  noteHash,
  publishNotes,
  readMarker,
  releaseText,
  tagFor,
} from "./publish-patch-notes.mjs";

const note = {
  slug: "2026-12-20-test",
  title: "Test",
  date: "2026-12-20",
  summary: "Summary",
  body: "Body",
};

const clipNote = {
  ...note,
  body: 'Body\n\n![Clip one](one.mp4 "Text.")\n\n![Clip two](two.mp4 "Text.")\n\nEnd',
};
const readClips = (n) =>
  n.body.includes("mp4")
    ? ["one", "two"].map((name) => ({
        name: `${name}-wide.mp4`,
        title: `Clip ${name}`,
        data: Buffer.from(`${name} bytes`),
      }))
    : [];

/** In-memory releases plus a Discord that answers each request from `replies`. */
function setup({ releases = [], replies = [], clipFiles = readClips } = {}) {
  const calls = [];
  const github = {
    list: async () => structuredClone(releases),
    create: async (tag_name, name, body) => {
      const release = { id: releases.length + 1, tag_name, name, body };
      releases.push(release);
      return release;
    },
    update: async (id, name, body) =>
      Object.assign(
        releases.find((r) => r.id === id),
        { name, body },
      ),
  };
  const discord = discordClient(
    "https://discord.test/api/webhooks/1/token",
    "owner/repo",
    async (url, init) => {
      calls.push({
        method: init.method,
        path: url.pathname,
        headers: init.headers,
        body: init.body,
        stateDuring: readMarker(releases[0]?.body)?.state,
      });
      const reply = replies.shift();
      if (reply instanceof Error) throw reply;
      return reply;
    },
  );
  const run = (notes = [note]) =>
    publishNotes(notes, { github, discord, clipFiles, log: () => {} });
  return { run, calls, releases, github };
}

const sent = () => Response.json({ id: "42" });
const status = (code) => new Response("{}", { status: code });

test("posts a new note once, marking it before contacting Discord", async () => {
  const { run, calls, releases } = setup({ replies: [sent()] });
  assert.deepEqual(await run(), []);
  assert.deepEqual(await run(), []);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].stateDuring, "sending");
  assert.equal(readMarker(releases[0].body).id, "42");
});

test("a changed note edits the message instead of posting again", async () => {
  const { run, calls } = setup({ replies: [sent(), sent()] });
  await run();
  const changed = [{ ...note, summary: "Fixed typo" }];
  assert.deepEqual(await run(changed), []);
  await run(changed);
  assert.deepEqual(
    calls.map((c) => c.method),
    ["POST", "PATCH"],
  );
  assert.ok(calls[1].path.endsWith("/messages/42"));
});

test("a refused post is retried", async () => {
  const { run, calls, releases } = setup({ replies: [status(429), sent()] });
  assert.equal((await run()).length, 1);
  assert.equal(readMarker(releases[0].body).state, "failed");
  assert.deepEqual(await run(), []);
  await run();
  assert.equal(calls.length, 2);
});

for (const [name, reply] of [
  ["timeout", new Error("timeout")],
  ["server error", status(502)],
  ["reply without an id", status(200)],
]) {
  test(`an unclear post (${name}) is never repeated and keeps failing`, async () => {
    const { run, calls } = setup({ replies: [reply] });
    assert.equal((await run()).length, 1);
    assert.equal((await run()).length, 1);
    assert.equal(calls.length, 1);
  });
}

test("failing to save the message id never leads to a second post", async () => {
  const { run, calls, github } = setup({ replies: [sent()] });
  const { update } = github;
  github.update = async () => {
    throw new Error("GitHub down");
  };
  assert.equal((await run()).length, 1);
  github.update = update;
  assert.equal((await run()).length, 1);
  assert.equal(calls.length, 1);
});

test("nothing is posted when the release cannot be created", async () => {
  const { run, calls, github } = setup();
  github.create = async () => {
    throw new Error("already_exists");
  };
  assert.equal((await run()).length, 1);
  assert.equal(calls.length, 0);
});

test("releases from before markers are never posted, only updated", async () => {
  const old = { id: 1, tag_name: tagFor(note), name: "Test", body: "stale" };
  const { run, calls, releases } = setup({ releases: [old] });
  assert.deepEqual(await run(), []);
  assert.equal(releases[0].body, releaseText(note));
  assert.equal(calls.length, 0);
});

test("a failed edit is retried; a deleted message stays deleted", async () => {
  const deleted = Response.json({ code: 10008 }, { status: 404 });
  const { run, calls, releases } = setup({
    replies: [sent(), status(500), deleted],
  });
  await run();
  const changed = [{ ...note, body: "New" }];
  assert.equal((await run(changed)).length, 1);
  assert.match(releases[0].body, /New/, "GitHub is updated all the same");
  assert.deepEqual(await run(changed), []);
  await run(changed);
  assert.deepEqual(
    calls.map((c) => c.method),
    ["POST", "PATCH", "PATCH"],
  );
});

test("a deleted webhook is not taken for a deleted message", async () => {
  const gone = Response.json({ code: 10015 }, { status: 404 });
  const { run, calls } = setup({ replies: [sent(), gone, sent()] });
  await run();
  const changed = [{ ...note, body: "New" }];
  assert.equal((await run(changed)).length, 1);
  assert.deepEqual(await run(changed), []);
  assert.equal(calls.length, 3);
});

test("a message confirmed by hand can still be edited", async () => {
  const { run, calls, releases } = setup({
    replies: [new Error("timeout"), sent()],
  });
  await run();
  releases[0].body = releases[0].body.replace("sending", "sent id=42");
  assert.deepEqual(await run(), []);
  assert.deepEqual(await run(), []);
  assert.ok(calls[1].path.endsWith("/messages/42"));
  assert.equal(calls.length, 2);
});

test("one note's problem does not block the next", async () => {
  const { run, calls } = setup({ replies: [status(400), sent()] });
  const problems = await run([note, { ...note, slug: "2026-12-21-next" }]);
  assert.equal(problems.length, 1);
  assert.equal(calls.length, 2);
});

/** The parts of a multipart body, sent through a real request to encode it. */
async function multipart(call) {
  assert.equal(call.headers["Content-Type"], undefined, "fetch sets it");
  const request = new Request("https://discord.test", {
    method: "POST",
    body: call.body,
  });
  assert.match(
    request.headers.get("content-type"),
    /^multipart\/form-data; boundary=/,
  );
  return request.formData();
}

test("a new note's clips go in the same message as its embed", async () => {
  const { run, calls, releases } = setup({ replies: [sent()] });
  assert.deepEqual(await run([clipNote]), []);
  assert.deepEqual(await run([clipNote]), []);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].stateDuring, "sending");

  const form = await multipart(calls[0]);
  const payload = JSON.parse(form.get("payload_json"));
  assert.equal(payload.embeds[0].title, "Test");
  assert.deepEqual(payload.attachments, [
    { id: 0, filename: "one-wide.mp4", description: "Clip one" },
    { id: 1, filename: "two-wide.mp4", description: "Clip two" },
  ]);
  const files = [form.get("files[0]"), form.get("files[1]")];
  assert.deepEqual(
    files.map((f) => [f.name, f.type]),
    [
      ["one-wide.mp4", "video/mp4"],
      ["two-wide.mp4", "video/mp4"],
    ],
  );
  assert.equal(await files[1].text(), "two bytes");
  assert.match(releases[0].body, /Body\n\nEnd/, "GitHub gets the words only");
  assert.doesNotMatch(releases[0].body, /mp4/);
});

test("a note without clips posts plain JSON", async () => {
  const { run, calls } = setup({ replies: [sent()] });
  await run();
  assert.equal(calls[0].headers["Content-Type"], "application/json");
  assert.deepEqual(Object.keys(JSON.parse(calls[0].body)), ["embeds"]);
});

test("an unreadable clip stops the note before anything is written", async () => {
  let broken = true;
  const { run, calls, releases } = setup({
    replies: [sent()],
    clipFiles: (n) => {
      if (broken) throw new Error("no such file");
      return readClips(n);
    },
  });
  assert.match((await run([clipNote]))[0], /no such file/);
  assert.equal(calls.length, 0);
  assert.equal(releases.length, 0);
  broken = false;
  assert.deepEqual(await run([clipNote]), []);
  assert.equal(calls.length, 1);
});

test("editing a note keeps the clips on its message", async () => {
  const message = Response.json({
    id: "42",
    attachments: [{ id: "7", url: "x" }, { id: "8" }],
  });
  const { run, calls } = setup({ replies: [sent(), message, sent()] });
  await run([clipNote]);
  const changed = [{ ...clipNote, summary: "Fixed typo" }];
  assert.deepEqual(await run(changed), []);
  assert.deepEqual(await run(changed), []);
  assert.deepEqual(
    calls.map((c) => c.method),
    ["POST", "GET", "PATCH"],
  );
  const edit = JSON.parse(calls[2].body);
  assert.deepEqual(edit.attachments, [{ id: "7" }, { id: "8" }]);
  assert.equal(edit.embeds[0].description, "Fixed typo");
});

test("an edit waits when the message's clips can't be read", async () => {
  const { run, calls } = setup({ replies: [sent(), status(500)] });
  await run([clipNote]);
  const problems = await run([{ ...clipNote, summary: "New" }]);
  assert.equal(problems.length, 1);
  assert.deepEqual(
    calls.map((c) => c.method),
    ["POST", "GET"],
  );
});

test("changing only a note's clips leaves Discord and GitHub alone", async () => {
  const { run, calls } = setup({ replies: [sent()] });
  await run([clipNote]);
  const other = clipNote.body.replace("one.mp4", "other.mp4");
  assert.deepEqual(await run([{ ...clipNote, body: other }]), []);
  assert.equal(calls.length, 1);
});

test("published notes keep their hash", () => {
  // From before clips existed. A new value would edit every old message.
  assert.equal(noteHash(note), "b54e361d6692fa71");
});

test("clips are read from disk, and one over Discord's limit is refused", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "clips-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const read = clipReader(dir);
  assert.deepEqual(read(note), []);
  assert.throws(() => read(clipNote), /ENOENT/);
  writeFileSync(join(dir, "one-wide.mp4"), "one");
  writeFileSync(join(dir, "two-wide.mp4"), Buffer.alloc(20 * 1024 * 1024));
  assert.deepEqual(
    read(clipNote).map((f) => [f.name, f.title, f.data.length]),
    [
      ["one-wide.mp4", "Clip one", 3],
      ["two-wide.mp4", "Clip two", 20 * 1024 * 1024],
    ],
  );
  writeFileSync(join(dir, "two-wide.mp4"), Buffer.alloc(20 * 1024 * 1024 + 1));
  assert.throws(() => read(clipNote), /limit/);
});
