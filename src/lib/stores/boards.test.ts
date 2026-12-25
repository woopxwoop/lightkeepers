/**
 * Static boards publish one phase. A stale cycle stays visible, and a
 * failed refetch does not pretend the previous teams were never loaded.
 *
 * Run: pnpm exec tsx --test src/lib/stores/boards.test.ts
 */
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { get } from "svelte/store";
import {
  abyssForecastBoard,
  liveStygianBoard,
  allTeamsStygian,
  allTeamsAbyss,
  ensureStaticBoards,
  resetStaticBoards,
  staticBoardsPhase,
  staticBoardsView,
  type StaticBoardsPhase,
} from "./boards.ts";
import { setVersionNumbers } from "./boards.ts";

function payload(abyss: number, stygian: number) {
  return {
    allTeamsAbyss: [{ team_key: `abyss-${abyss}` }],
    allTeamsStygian: [{ team_key: `stygian-${stygian}` }],
    latestAbyssVersion: { version_number: abyss },
    latestStygianVersion: { version_number: stygian },
  };
}

function jsonResponse(body: unknown): Response {
  return Response.json(body);
}

const realFetch = globalThis.fetch;

beforeEach(() => {
  resetStaticBoards();
  setVersionNumbers(6, 3);
});

afterEach(() => {
  resetStaticBoards();
  globalThis.fetch = realFetch;
});

describe("staticBoardsView", () => {
  it("maps each phase to one screen", () => {
    const cases: [StaticBoardsPhase, string][] = [
      [{ phase: "cold" }, "loading"],
      [{ phase: "loading" }, "loading"],
      [{ phase: "current" }, "board"],
      [{ phase: "stale" }, "stale"],
      [{ phase: "error", retained: false }, "empty-error"],
      [{ phase: "error", retained: true }, "stale"],
    ];
    for (const [phase, expect] of cases) {
      const view = staticBoardsView(phase);
      if (expect === "loading" || expect === "empty-error") {
        assert.equal(view.kind, expect);
      } else if (expect === "board") {
        assert.deepEqual(view, { kind: "board", notice: null });
      } else {
        assert.deepEqual(view, { kind: "board", notice: expect });
      }
    }
  });
});

describe("ensureStaticBoards", () => {
  it("stores a payload that matches the layout versions as current", async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return jsonResponse(payload(6, 3));
    };

    await ensureStaticBoards();
    await ensureStaticBoards();

    assert.equal(calls, 1);
    assert.equal(get(staticBoardsPhase).phase, "current");
    assert.equal(get(allTeamsAbyss)[0]?.team_key, "abyss-6");
  });

  for (const closesAfter of [0, 240_000, 600_000]) {
    it(`discovers a new live cycle after a visit (previous lifetime ${closesAfter}ms)`, async (t) => {
      const now = Date.UTC(2026, 11, 24);
      t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
      let calls = 0;
      const visit = () => ensureStaticBoards({ refreshLive: true });
      globalThis.fetch = async () => {
        calls++;
        return jsonResponse({
          ...payload(6, 3),
          liveStygian:
            calls === 1 && !closesAfter
              ? null
              : {
                  scheduleId: calls,
                  openTime: new Date(Date.now()).toISOString(),
                  closeTime: new Date(
                    now + (calls === 1 ? closesAfter : DAY),
                  ).toISOString(),
                },
        });
      };
      await ensureStaticBoards();
      const measured = get(allTeamsStygian);
      t.mock.timers.tick(299_999);
      await visit();
      assert.equal(calls, 1);
      t.mock.timers.tick(1);
      assert.equal(calls, 1);
      const pending = visit();
      assert.equal(get(staticBoardsPhase).phase, "current");
      await pending;
      assert.equal(get(liveStygianBoard)?.scheduleId, 2);
      assert.equal(get(allTeamsStygian), measured);
      t.mock.timers.tick(300_000);
      globalThis.fetch = async () => {
        calls++;
        return new Response(null, { status: 503 });
      };
      await visit();
      await visit();
      assert.equal(calls, 3);
      assert.equal(get(staticBoardsPhase).phase, "current");
      assert.equal(get(liveStygianBoard)?.scheduleId, 2);
    });
  }

  it("keeps measured teams and drops the live lineup at close or a version bump", async (t) => {
    const now = Date.UTC(2026, 11, 24);
    t.mock.timers.enable({ apis: ["Date", "setTimeout"], now });
    const liveStygian = {
      scheduleId: 5269014,
      openTime: new Date(now).toISOString(),
      closeTime: new Date(now + 40 * DAY).toISOString(),
    };
    globalThis.fetch = async () =>
      jsonResponse({ ...payload(6, 3), liveStygian });
    await ensureStaticBoards();
    assert.equal(get(allTeamsStygian)[0]?.team_key, "stygian-3");
    t.mock.timers.tick(25 * DAY);
    assert.equal(get(liveStygianBoard)?.scheduleId, 5269014);
    t.mock.timers.tick(15 * DAY);
    assert.equal(get(liveStygianBoard), null);
    resetStaticBoards();
    liveStygian.closeTime = new Date(Date.now() + DAY).toISOString();
    await ensureStaticBoards();
    assert.equal(get(liveStygianBoard)?.scheduleId, 5269014);
    setVersionNumbers(6, 4);
    assert.equal(get(liveStygianBoard), null);
  });

  const forecastPayload = {
    ...payload(6, 3),
    abyssForecast: {
      afterVersion: 6,
      closeTime: "2027-01-16T00:00:00Z",
      enemies: { openTime: "2026-12-16T00:00:00Z" },
      teams: [{ team_key: "predicted" }],
    },
  };
  const DAY = 86_400_000;

  it("shows a forecast while its Abyss is open, with no further visit", async (t) => {
    t.mock.timers.enable({
      apis: ["Date", "setTimeout"],
      now: Date.parse("2026-12-15T00:00:00Z"),
    });
    globalThis.fetch = async () => jsonResponse(forecastPayload);

    await ensureStaticBoards();
    assert.equal(get(abyssForecastBoard), null);

    t.mock.timers.tick(DAY);
    assert.equal(get(abyssForecastBoard)?.teams[0]?.team_key, "predicted");

    // 31 days, past the longest delay setTimeout accepts.
    t.mock.timers.tick(25 * DAY);
    assert.notEqual(get(abyssForecastBoard), null);
    t.mock.timers.tick(6 * DAY);
    assert.equal(get(abyssForecastBoard), null);
  });

  it("drops a forecast once a newer version is known, even if boards lag", async (t) => {
    t.mock.timers.enable({
      apis: ["Date"],
      now: Date.parse("2026-12-17T00:00:00Z"),
    });
    globalThis.fetch = async () => jsonResponse(forecastPayload);

    await ensureStaticBoards();
    assert.notEqual(get(abyssForecastBoard), null);

    setVersionNumbers(7, 3);
    assert.equal(get(abyssForecastBoard), null);

    await ensureStaticBoards();
    assert.equal(get(staticBoardsPhase).phase, "stale");
    assert.equal(get(abyssForecastBoard), null);
  });

  it("keeps a behind payload and tells the screen it is the previous cycle", async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return jsonResponse(payload(5, 2));
    };

    await ensureStaticBoards();

    assert.equal(calls, 2);
    assert.equal(get(staticBoardsPhase).phase, "stale");
    assert.equal(get(allTeamsAbyss)[0]?.team_key, "abyss-5");
    assert.deepEqual(staticBoardsView(get(staticBoardsPhase)), {
      kind: "board",
      notice: "stale",
    });

    await ensureStaticBoards();
    assert.equal(calls, 2);

    await ensureStaticBoards({ force: true });
    assert.equal(calls, 4);
  });

  it("is an empty error when the first fetch fails", async () => {
    globalThis.fetch = async () => new Response("nope", { status: 500 });

    await assert.rejects(() => ensureStaticBoards());

    assert.deepEqual(get(staticBoardsPhase), {
      phase: "error",
      retained: false,
    });
    assert.equal(staticBoardsView(get(staticBoardsPhase)).kind, "empty-error");
  });

  it("does not refetch an error until retry is forced", async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      return new Response("nope", { status: 500 });
    };

    await assert.rejects(() => ensureStaticBoards());
    assert.equal(calls, 1);
    await ensureStaticBoards();
    assert.equal(calls, 1);
    assert.equal(get(staticBoardsPhase).phase, "error");

    await assert.rejects(() => ensureStaticBoards({ force: true }));
    assert.equal(calls, 2);
  });

  it("keeps teams when a later fetch fails", async () => {
    let calls = 0;
    globalThis.fetch = async () => {
      calls += 1;
      if (calls === 1) return jsonResponse(payload(6, 3));
      return new Response("nope", { status: 500 });
    };

    await ensureStaticBoards();
    setVersionNumbers(7, 3);
    await assert.rejects(() => ensureStaticBoards());

    assert.deepEqual(get(staticBoardsPhase), {
      phase: "error",
      retained: true,
    });
    assert.equal(get(allTeamsAbyss)[0]?.team_key, "abyss-6");
    assert.deepEqual(staticBoardsView(get(staticBoardsPhase)), {
      kind: "board",
      notice: "stale",
    });
  });

  it("drops a fetch that finishes after reset", async () => {
    let release!: (value: Response) => void;
    const gate = new Promise<Response>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    globalThis.fetch = () => {
      calls += 1;
      return gate;
    };

    const pending = ensureStaticBoards();
    resetStaticBoards();
    setVersionNumbers(6, 3);
    release(jsonResponse(payload(6, 3)));
    await pending;

    assert.equal(get(allTeamsAbyss).length, 0);
    assert.equal(get(staticBoardsPhase).phase, "cold");

    globalThis.fetch = async () => {
      calls += 1;
      return jsonResponse(payload(6, 3));
    };
    await ensureStaticBoards();
    assert.equal(get(staticBoardsPhase).phase, "current");
    assert.equal(get(allTeamsAbyss)[0]?.team_key, "abyss-6");
  });

  it("marks the retained board stale while a new cycle is still loading", async () => {
    globalThis.fetch = async () => jsonResponse(payload(6, 3));
    await ensureStaticBoards();

    let release!: (value: Response) => void;
    const gate = new Promise<Response>((resolve) => {
      release = resolve;
    });
    globalThis.fetch = () => gate;
    setVersionNumbers(7, 3);
    const pending = ensureStaticBoards();

    assert.equal(get(staticBoardsPhase).phase, "stale");
    assert.equal(get(allTeamsAbyss)[0]?.team_key, "abyss-6");
    assert.deepEqual(staticBoardsView(get(staticBoardsPhase)), {
      kind: "board",
      notice: "stale",
    });

    release(jsonResponse(payload(7, 3)));
    await pending;
    assert.equal(get(staticBoardsPhase).phase, "current");
    assert.equal(get(allTeamsAbyss)[0]?.team_key, "abyss-7");
  });

  it("marks current boards stale as soon as layout versions move ahead", async () => {
    globalThis.fetch = async () => jsonResponse(payload(6, 3));
    await ensureStaticBoards();
    assert.equal(get(staticBoardsPhase).phase, "current");

    setVersionNumbers(7, 3);

    assert.equal(get(staticBoardsPhase).phase, "stale");
    assert.equal(get(allTeamsAbyss)[0]?.team_key, "abyss-6");
  });

  it("keeps an applied empty board when a later fetch fails", async () => {
    globalThis.fetch = async () =>
      jsonResponse({
        allTeamsAbyss: [],
        allTeamsStygian: [],
        latestAbyssVersion: { version_number: 6 },
        latestStygianVersion: { version_number: 3 },
      });
    await ensureStaticBoards();
    assert.equal(get(allTeamsAbyss).length, 0);
    assert.equal(get(staticBoardsPhase).phase, "current");

    globalThis.fetch = async () => new Response("nope", { status: 500 });
    setVersionNumbers(7, 3);
    await assert.rejects(() => ensureStaticBoards());

    assert.deepEqual(get(staticBoardsPhase), {
      phase: "error",
      retained: true,
    });
    assert.equal(staticBoardsView(get(staticBoardsPhase)).kind, "board");
  });
});
