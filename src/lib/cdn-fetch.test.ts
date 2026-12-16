import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fetchWithTimeout, withDeadline } from "./cdn-fetch.ts";

/** A fetch that never settles unless its signal aborts — a stalled upstream. */
const hangingFetch: typeof fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    const signal = init?.signal;
    if (!signal) return;
    if (signal.aborted) reject(signal.reason);
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
  });

describe("withDeadline", () => {
  it("passes a timely response through untouched", async () => {
    const ok = new Response("ok", { status: 200 });
    const fetchFn = withDeadline(async () => ok, 1_000);
    assert.equal(await fetchFn("https://example.test"), ok);
  });

  it("aborts a stalled request with a final AbortError naming the deadline", async () => {
    const fetchFn = withDeadline(hangingFetch, 30);
    const started = Date.now();
    await assert.rejects(fetchFn("https://example.test"), {
      name: "AbortError",
      message: /30 ms deadline/,
    });
    assert.ok(Date.now() - started < 1_000, "settles near the deadline");
  });

  it("still honours the caller's own abort signal", async () => {
    const fetchFn = withDeadline(hangingFetch, 10_000);
    const controller = new AbortController();
    const pending = fetchFn("https://example.test", {
      signal: controller.signal,
    });
    controller.abort(new Error("caller cancelled"));
    await assert.rejects(pending, /caller cancelled/);
  });

  it("keeps the caller's other init options", async () => {
    let seen: RequestInit | undefined;
    const fetchFn = withDeadline(async (_input, init) => {
      seen = init;
      return new Response(null, { status: 204 });
    }, 1_000);
    await fetchFn("https://example.test", {
      method: "POST",
      headers: { "x-test": "1" },
    });
    assert.equal(seen?.method, "POST");
    assert.deepEqual(seen?.headers, { "x-test": "1" });
    assert.ok(seen?.signal instanceof AbortSignal);
  });
});

describe("fetchWithTimeout retries", () => {
  const realFetch = globalThis.fetch;
  const realWarn = console.warn;
  let calls: RequestInit[] = [];

  /** Stub global fetch with a script of responses (or thrown errors), one per call. */
  function script(...steps: Array<number | Error>) {
    calls = [];
    globalThis.fetch = (async (
      _input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      calls.push(init ?? {});
      const step = steps[Math.min(calls.length, steps.length) - 1];
      if (step instanceof Error) throw step;
      return new Response(`status ${step}`, { status: step });
    }) as typeof fetch;
  }

  const fast = { retryDelayMs: 0 };

  beforeEach(() => {
    console.warn = () => {};
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    console.warn = realWarn;
  });

  it("retries a transient 500 and returns the success", async () => {
    script(500, 200);
    const res = await fetchWithTimeout(
      "https://cdn.test/a.json",
      undefined,
      1_000,
      fast,
    );
    assert.equal(res.status, 200);
    assert.equal(calls.length, 2);
  });

  it("gives up after the retry budget and returns the last error response", async () => {
    script(500, 503, 522, 200);
    const res = await fetchWithTimeout(
      "https://cdn.test/a.json",
      undefined,
      1_000,
      fast,
    );
    assert.equal(res.status, 522);
    assert.equal(calls.length, 3, "1 attempt + 2 retries by default");
  });

  it("treats 404 as final", async () => {
    script(404, 200);
    const res = await fetchWithTimeout(
      "https://cdn.test/missing.json",
      undefined,
      1_000,
      fast,
    );
    assert.equal(res.status, 404);
    assert.equal(calls.length, 1);
  });

  it("does not retry a 501", async () => {
    script(501, 200);
    const res = await fetchWithTimeout(
      "https://cdn.test/a.json",
      undefined,
      1_000,
      fast,
    );
    assert.equal(res.status, 501);
    assert.equal(calls.length, 1);
  });

  it("never repeats a non-idempotent request", async () => {
    script(500, 200);
    const res = await fetchWithTimeout(
      "https://cdn.test/a.json",
      { method: "POST" },
      1_000,
      fast,
    );
    assert.equal(res.status, 500);
    assert.equal(calls.length, 1);
  });

  it("retries a network failure", async () => {
    script(new TypeError("fetch failed"), 200);
    const res = await fetchWithTimeout(
      "https://cdn.test/a.json",
      undefined,
      1_000,
      fast,
    );
    assert.equal(res.status, 200);
    assert.equal(calls.length, 2);
  });

  it("does not retry its own timeout", async () => {
    calls = [];
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(init ?? {});
      return hangingFetch("https://cdn.test/slow.json", init);
    }) as typeof fetch;
    await assert.rejects(
      fetchWithTimeout("https://cdn.test/slow.json", undefined, 30, fast),
      { name: "AbortError" },
    );
    assert.equal(calls.length, 1);
  });

  it("retries: 0 turns retrying off", async () => {
    script(500, 200);
    const res = await fetchWithTimeout("https://cdn.test/a.json", {}, 1_000, {
      retries: 0,
    });
    assert.equal(res.status, 500);
    assert.equal(calls.length, 1);
  });

  it("honours the caller's signal and stops retrying once it aborts", async () => {
    const controller = new AbortController();
    calls = [];
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(init ?? {});
      return hangingFetch("https://cdn.test/a.json", init);
    }) as typeof fetch;
    const pending = fetchWithTimeout(
      "https://cdn.test/a.json",
      { signal: controller.signal },
      10_000,
      fast,
    );
    controller.abort(new Error("caller cancelled"));
    await assert.rejects(pending, /caller cancelled/);
    assert.equal(calls.length, 1);
  });

  it("shares one timeout across attempts instead of restarting it", async () => {
    calls = [];
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(init ?? {});
      return calls.length === 1
        ? Promise.resolve(new Response("", { status: 500 }))
        : hangingFetch(input, init);
    }) as typeof fetch;
    await assert.rejects(
      fetchWithTimeout("https://cdn.test/a.json", undefined, 50, fast),
      { name: "AbortError" },
    );
    assert.equal(calls.length, 2);
    assert.equal(calls[0].signal, calls[1].signal);
  });

  it("ends the backoff when the timeout passes", async () => {
    script(500, 200);
    await assert.rejects(
      fetchWithTimeout("https://cdn.test/a.json", undefined, 30, {
        retryDelayMs: 60_000,
      }),
      { name: "AbortError" },
    );
    assert.equal(calls.length, 1);
  });

  it("ends the backoff when the caller aborts", async () => {
    const controller = new AbortController();
    script(500, 200);
    const pending = fetchWithTimeout(
      "https://cdn.test/a.json",
      { signal: controller.signal },
      10_000,
      { retryDelayMs: 60_000 },
    );
    setTimeout(() => controller.abort(new Error("caller cancelled")), 10);
    await assert.rejects(pending, /caller cancelled/);
    assert.equal(calls.length, 1);
  });
});
