import assert from "node:assert/strict";
import { test } from "node:test";
import {
  discordClient,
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
