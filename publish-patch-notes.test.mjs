import assert from "node:assert/strict";
import { test } from "node:test";
import {
  discordClient,
  noteHash,
  publishNotes,
  readMarker,
  releaseText,
  tagFor,
  withMarker,
} from "./publish-patch-notes.mjs";
import { prng } from "./src/lib/testing/prng.ts";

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
/** In-memory releases plus a Discord that answers each request from `replies`. */
function setup({ releases = [], replies = [] } = {}) {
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
    publishNotes(notes, { github, discord, log: () => {} });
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

test("a note with clips posts plain JSON, and its release gets the words only", async () => {
  const { run, calls, releases } = setup({ replies: [sent()] });
  assert.deepEqual(await run([clipNote]), []);
  assert.deepEqual(await run([clipNote]), []);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers["Content-Type"], "application/json");
  assert.deepEqual(Object.keys(JSON.parse(calls[0].body)), ["embeds"]);
  assert.match(releases[0].body, /Body\n\nEnd/);
  assert.doesNotMatch(releases[0].body, /mp4/);
});

/** `clipNote`'s hash from when its videos were attached. */
const HASH_WITH_VIDEOS = "2ecbbd31090f7395";
const postedWithVideos = () => ({
  id: 1,
  tag_name: tagFor(clipNote),
  name: clipNote.title,
  body: withMarker(clipNote, `sent id=42 hash=${HASH_WITH_VIDEOS}`),
});

test("a message posted with videos is edited once to drop them", async () => {
  const { run, calls } = setup({
    releases: [postedWithVideos()],
    replies: [sent()],
  });
  assert.deepEqual(await run([clipNote]), []);
  assert.deepEqual(await run([clipNote]), []);
  assert.deepEqual(
    calls.map((c) => c.method),
    ["PATCH"],
  );
  assert.ok(calls[0].path.endsWith("/messages/42"));
  assert.deepEqual(JSON.parse(calls[0].body).attachments, []);
});

test("dropping the videos is retried after a failed edit", async () => {
  const { run, calls } = setup({
    releases: [postedWithVideos()],
    replies: [status(500), new Error("timeout"), sent()],
  });
  assert.equal((await run([clipNote])).length, 1);
  assert.equal((await run([clipNote])).length, 1);
  assert.deepEqual(await run([clipNote]), []);
  assert.deepEqual(await run([clipNote]), []);
  assert.deepEqual(
    calls.map((c) => c.method),
    ["PATCH", "PATCH", "PATCH"],
  );
  assert.deepEqual(JSON.parse(calls[2].body).attachments, []);
});

test("random failures: never posted twice, videos dropped exactly once", async () => {
  const plain = { ...note, slug: "plain" };
  const fresh = { ...clipNote, slug: "fresh" };
  const old = { ...clipNote, slug: "old" };
  for (let seed = 0; seed < 300; seed++) {
    const { int } = prng(seed);
    const release = (n, id, hash) => ({
      id,
      tag_name: tagFor(n),
      name: n.title,
      body: withMarker(n, `sent id=${id} hash=${hash}`),
    });
    const replies = [];
    const { run, calls } = setup({
      releases: [
        release(old, 1, HASH_WITH_VIDEOS),
        release(plain, 2, noteHash(plain)),
      ],
      replies,
    });
    let accepted = 0;
    let unclear = 0;
    let dropped = 0;
    for (let i = 0; i < 12; i++) {
      replies.length = 0;
      const roll = int(4);
      const make = [
        sent,
        () => status(400),
        () => status(500),
        () => new Error("timeout"),
      ][roll];
      replies.push(make(), make());
      const before = calls.length;
      await run([old, plain, fresh]);
      for (const call of calls.slice(before)) {
        assert.ok(!call.path.endsWith("/2"), `seed ${seed}: plain note edited`);
        if (call.method === "PATCH") {
          assert.ok(call.path.endsWith("/messages/1"), `seed ${seed}`);
          assert.deepEqual(JSON.parse(call.body).attachments, []);
          assert.equal(dropped, 0, `seed ${seed}: edited again`);
          if (roll === 0) dropped++;
        } else {
          assert.equal(accepted + unclear, 0, `seed ${seed}: posted again`);
          if (roll === 0) accepted++;
          if (roll >= 2) unclear++;
        }
      }
    }
    replies.length = 0;
    replies.push(sent(), sent());
    await run([old, plain, fresh]);
    const patches = calls.filter((c) => c.method === "PATCH");
    assert.ok(patches.length >= 1, `seed ${seed}: videos never dropped`);
  }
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
