/**
 * What each CDN loader does with every kind of answer. The loaders share
 * `cdn-file.ts`, and each differs in what a missing file means.
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { registerHooks } from "node:module";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it, mock } from "node:test";
import { gzipSync } from "node:zlib";
import type { UpgradeCostsCatalog } from "#lib/types/upgrade-costs.js";

// The loaders' caches import `valkey.ts`, which reads Kit's private env. Plain
// tsx can't resolve that, so answer "nothing in Valkey".
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "#lib/server/valkey.js"
      ? {
          url: "data:text/javascript,export async function valkeyGetJsonWithTtl() {} export async function valkeySetJson() {}",
          shortCircuit: true,
        }
      : next(specifier, context),
});

const { unzipText } = await import("./cdn-file.ts");
const { getEmoteIndex } = await import("./emotes.ts");
const { getTcgCardsFile } = await import("./tcg-cards.ts");
const { getCharacterKitResult } = await import("./character-kit.ts");
const { getCharacterIndexFile, getCharacterSummary } =
  await import("./character-summary.ts");
const { fetchTheaterSeasons } = await import("./theater.ts");
const { getInvestmentFile, getSimConfigText, getSimRotationSample } =
  await import("./team-config.ts");

// Taken now: a test that mocks twice restores only to its first mock.
const realFetch = globalThis.fetch;
const realTimeout = globalThis.setTimeout;

type Reply = { status?: number; body?: string | Uint8Array<ArrayBuffer> };

/** Answers every fetch, and counts bodies the loader threw away unread. */
function stubCdn(reply: Reply | ((url: string) => Reply)) {
  const seen = { urls: [] as string[], cancelled: 0 };
  mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const url = String(input);
    seen.urls.push(url);
    const { status = 200, body } =
      typeof reply === "function" ? reply(url) : reply;
    if (status === 204) return new Response(null, { status });
    const bytes = typeof body === "string" ? Buffer.from(body) : body;
    return new Response(
      new ReadableStream({
        start(controller) {
          if (bytes?.byteLength) controller.enqueue(new Uint8Array(bytes));
          controller.close();
        },
        cancel() {
          seen.cancelled++;
        },
      }),
      { status },
    );
  });
  return seen;
}

const json = (value: unknown): Reply => ({ body: JSON.stringify(value) });
const gzip = (value: unknown): Reply => ({
  body: new Uint8Array(gzipSync(JSON.stringify(value))),
});
/** `Error` with exactly this text: it's what the logs show. */
const says = (message: string) => ({ message });

afterEach(() => mock.restoreAll());

// 403 and 501 are failures `fetchWithTimeout` doesn't retry.
describe("a file that must exist", () => {
  const loaders: [string, () => Promise<unknown>][] = [
    ["emotes CDN", getEmoteIndex],
    ["investment CDN", getInvestmentFile],
    ["character index CDN", getCharacterIndexFile],
  ];
  for (const [name, load] of loaders) {
    it(`${name}: any failed status throws, a missing file too`, async () => {
      for (const status of [403, 404, 410, 501]) {
        stubCdn({ status });
        await assert.rejects(load(), says(`${name} HTTP ${status}`));
      }
    });
  }

  it("reads JSON, gzipped or not", async () => {
    stubCdn(json({ characters: {} }));
    assert.deepEqual(await getEmoteIndex(), { characters: {} });
    stubCdn(gzip({ teams: ["é"] }));
    assert.deepEqual(await getInvestmentFile(), { teams: ["é"] });
  });

  it("the character index rejects bad JSON, then reads gzip", async () => {
    stubCdn({ body: "{" });
    await assert.rejects(
      getCharacterIndexFile(),
      says("character index: invalid JSON"),
    );
    stubCdn(gzip({ characters: { Nobody: { key: "Nobody", weapons: [] } } }));
    assert.ok((await getCharacterIndexFile()).characters.Nobody);
  });
});

describe("a file that can be missing", () => {
  const loaders: [string, (key: string) => Promise<unknown>][] = [
    ["character summary KEY unavailable:", getCharacterSummary],
    ["sim config KEY unavailable:", getSimConfigText],
    ["sim rotation KEY unavailable:", getSimRotationSample],
    ["character kit KEY unavailable (live):", getCharacterKitResult],
  ];
  for (const [text, load] of loaders) {
    it(`${text} throws, and only 404 and 410 are null`, async () => {
      const name = text.split(" ").slice(0, 2).join("");
      for (const status of [403, 501]) {
        const key = `${name}${status}`;
        stubCdn({ status });
        await assert.rejects(
          load(key),
          says(`${text.replace("KEY", key)} HTTP ${status}`),
        );
      }
      for (const status of [404, 410]) {
        const key = `${name}${status}`;
        stubCdn({ status });
        assert.equal(await load(key), null);
        const again = stubCdn({ status: 501 });
        assert.equal(await load(key), null);
        assert.equal(again.urls.length, 0, "a missing file is remembered");
      }
    });
  }

  it("a summary with nothing in it is missing, and bad JSON throws", async () => {
    stubCdn({ status: 204 });
    assert.equal(await getCharacterSummary("Sum204"), null);
    stubCdn({ body: " \n" });
    assert.equal(await getCharacterSummary("SumEmpty"), null);
    stubCdn({ body: "{" });
    await assert.rejects(
      getCharacterSummary("SumBad"),
      says("character summary SumBad: invalid JSON"),
    );
  });

  it("a sim config is the text as sent", async () => {
    stubCdn({ body: "options iteration=1;\n" });
    assert.equal(await getSimConfigText("Cfg"), "options iteration=1;\n");
  });

  it("the TCG list falls back to the manual cards", async () => {
    stubCdn({ status: 403 });
    await assert.rejects(getTcgCardsFile(), says("tcg-cards CDN HTTP 403"));
    stubCdn({ status: 410 });
    const payload = await getTcgCardsFile();
    assert.equal(payload.provisional, true);
    assert.ok(payload.name_ids.length > 0);
  });
});

describe("sim rotation size limits", () => {
  const sample = (pad = 0) => ({
    seed: "1",
    sample_dps: 1,
    target_dps: 1,
    rel_err: 0,
    attempts: 1,
    duration_s: 1,
    characters: ["Furina"],
    events: [],
    pad: "x".repeat(pad),
  });
  const LIMIT = 512 * 1024;

  it("reads a sample, gzipped or not", async () => {
    stubCdn(gzip(sample()));
    assert.equal((await getSimRotationSample("RotGzip"))?.seed, "1");
    stubCdn(json(sample()));
    assert.equal((await getSimRotationSample("RotPlain"))?.seed, "1");
  });

  it("is null when too big before or after unzipping, or unreadable", async () => {
    stubCdn(json(sample(LIMIT)));
    assert.equal(await getSimRotationSample("RotBig"), null);
    const bomb = gzip(sample(LIMIT));
    assert.ok(bomb.body!.length < LIMIT);
    stubCdn(bomb);
    assert.equal(await getSimRotationSample("RotBomb"), null);
    for (const [key, body] of [
      ["RotEmpty", ""],
      ["RotBad", "{"],
      ["RotCut", new Uint8Array(gzipSync("{}").subarray(0, 12))],
    ] as const) {
      stubCdn({ body });
      assert.equal(await getSimRotationSample(key), null, key);
    }
  });
});

it("unzipText allows exactly the limit, gzipped or not", async () => {
  const text = Buffer.from("12345678");
  for (const buf of [text, gzipSync(text)]) {
    assert.equal(await unzipText(buf), "12345678");
    assert.equal(await unzipText(buf, 8), "12345678");
    await assert.rejects(unzipText(buf, 7), RangeError);
  }
});

describe("upgrade costs", () => {
  const file = (url: string, channel: string): Reply =>
    url.endsWith("curves.json") || url.endsWith("materials.json")
      ? json({})
      : url.endsWith("characters.json")
        ? json([{ name_id: channel, name: channel }])
        : json([]);
  const cdn = (beta: Reply | null) => (url: string) =>
    url.includes("/beta/") ? (beta ?? file(url, "Beta")) : file(url, "Live");
  const names = (catalog: UpgradeCostsCatalog) =>
    catalog.characters.map((c) => c.name_id).sort();

  /** A copy of the module with an empty cache, so tests don't share one. */
  const fresh = async (tag: string) =>
    (
      (await import(
        `./upgrade-costs.ts?${tag}`
      )) as typeof import("./upgrade-costs.ts")
    ).getUpgradeCostsCatalog;

  it("a failed or missing live file is a 502 that names it", async () => {
    mock.method(console, "warn", () => {});
    const load = await fresh("live");
    for (const status of [403, 404]) {
      stubCdn({ status });
      await assert.rejects(load(), {
        status: 502,
        body: {
          status: 502,
          message: `CDN live/curves.json returned HTTP ${status}`,
        },
      });
    }
  });

  it("goes on without beta, and logs why unless it's only missing", async () => {
    const warn = mock.method(console, "warn", () => {});
    for (const [status, warnings] of [
      [404, 0],
      [410, 0],
      [403, 4],
    ] as const) {
      warn.mock.resetCalls();
      stubCdn(cdn({ status }));
      const catalog = await (await fresh(`beta${status}`))();
      assert.deepEqual(names(catalog), ["Live"]);
      const logged = warn.mock.calls.map((c) => String(c.arguments[0]));
      assert.equal(logged.length, warnings, `${status}`);
      for (const text of logged) assert.match(text, /beta \S+ HTTP 403/);
    }
  });

  it("adds beta characters", async () => {
    stubCdn(cdn(null));
    assert.deepEqual(names(await (await fresh("both"))()), ["Beta", "Live"]);
  });
});

it("summaries and the index close an error page they don't read", async () => {
  const copy = (await import(
    `./character-summary.ts?${"unread"}`
  )) as typeof import("./character-summary.ts");
  for (const load of [
    () => copy.getCharacterSummary("Unread"),
    copy.getCharacterIndexFile,
  ]) {
    const seen = stubCdn({ status: 403, body: "error page" });
    await assert.rejects(load());
    assert.equal(seen.cancelled, 1);
  }
});

describe("a download that stops partway", () => {
  const stalled = async (name: string) =>
    (await import(`./${name}.ts?stalled`)) as Record<
      string,
      (key: string) => Promise<unknown>
    >;
  const loaders: [string, () => Promise<unknown>][] = [
    ["emotes", async () => (await stalled("emotes")).getEmoteIndex("")],
    ["TCG cards", async () => (await stalled("tcg-cards")).getTcgCardsFile("")],
    [
      "upgrade costs",
      async () => (await stalled("upgrade-costs")).getUpgradeCostsCatalog(""),
    ],
    ["character kit", () => getCharacterKitResult("Stalled")],
    ["character summary", () => getCharacterSummary("Stalled")],
    [
      "character index",
      async () =>
        (await stalled("character-summary")).getCharacterIndexFile(""),
    ],
    [
      "investment",
      async () => (await stalled("team-config")).getInvestmentFile(""),
    ],
    ["sim config", () => getSimConfigText("Stalled")],
    ["sim rotation", () => getSimRotationSample("Stalled")],
    ["Theater seasons", fetchTheaterSeasons],
  ];
  for (const [name, load] of loaders) {
    it(`${name}: fails, and isn't remembered`, { timeout: 3000 }, async (t) => {
      mock.method(console, "warn", () => {});
      let requests = 0;
      const server = createServer((_, res) => {
        requests++;
        res.writeHead(200, { "content-type": "application/json" });
        res.write("{");
      });
      await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
      t.after(() => {
        server.closeAllConnections();
        server.close();
      });
      const { port } = server.address() as AddressInfo;
      mock.method(globalThis, "fetch", (_: string, init?: RequestInit) =>
        realFetch(`http://127.0.0.1:${port}`, init),
      );
      // The real wait is 10 s.
      mock.method(globalThis, "setTimeout", (fn: () => void, ms?: number) =>
        realTimeout(fn, ms === 10_000 ? 150 : ms),
      );

      await assert.rejects(load(), { name: "AbortError" });
      const first = requests;
      await assert.rejects(load(), { name: "AbortError" });
      assert.ok(requests > first, "asks the CDN again");
    });
  }
});
