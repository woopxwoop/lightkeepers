import assert from "node:assert/strict";
import { afterEach, describe, it, mock } from "node:test";
import { loadPaneData } from "./pane-data.ts";

/** Answer fetches by path; returns the paths asked for. */
function serve(answer: (path: string) => unknown) {
  const asked: string[] = [];
  mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const path = decodeURIComponent(String(input));
    asked.push(path);
    const body = answer(path);
    return typeof body === "number"
      ? new Response("", { status: body })
      : Response.json(body);
  });
  return asked;
}

const kit = (name_id: string, extra = {}) => ({
  name_id,
  name: name_id,
  ...extra,
});

afterEach(() => mock.restoreAll());

describe("loadPaneData", () => {
  it("gives up on a stalled request, then tries again", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      mock.method(
        globalThis,
        "fetch",
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise((_, reject) => {
            init?.signal?.addEventListener("abort", () =>
              reject(init.signal!.reason),
            );
          }),
      );
      const stalled = loadPaneData("Stalled");
      mock.timers.tick(10_000);
      await assert.rejects(stalled, { name: "AbortError" });
    } finally {
      mock.timers.reset();
    }
    mock.restoreAll();
    serve((path) => (path.includes("/character-kit/") ? kit("Stalled") : 404));
    assert.equal((await loadPaneData("Stalled")).kit.name_id, "Stalled");
  });

  it("tries builds again after they failed, then keeps them", async () => {
    let up = false;
    const asked = serve((path) => {
      if (path.includes("/character-kit/")) return kit("Retry");
      return up ? { key: "Retry" } : 503;
    });
    const first = await loadPaneData("Retry");
    assert.equal(first.buildsUnavailable, true);
    assert.equal(first.kit.name_id, "Retry");

    up = true;
    assert.equal((await loadPaneData("Retry")).buildsUnavailable, false);
    const count = asked.length;
    await loadPaneData("Retry");
    assert.equal(asked.length, count);
  });

  it("keeps a character that simply has no builds", async () => {
    const asked = serve((path) =>
      path.includes("/character-kit/") ? kit("NoBuilds") : 404,
    );
    assert.equal((await loadPaneData("NoBuilds")).buildsUnavailable, false);
    await loadPaneData("NoBuilds");
    assert.equal(asked.length, 2);
  });

  it("loads the Traveler's other elements, skipping missing ones", async () => {
    serve((path) => {
      if (!path.includes("/character-kit/")) return 404;
      if (path.endsWith("/PlayerBoy")) {
        return kit("PlayerBoy", { is_traveler: true, element: "Pyro" });
      }
      return path.endsWith("-Anemo")
        ? kit("PlayerBoy-Anemo", { is_traveler: true, element: "Anemo" })
        : 404;
    });
    const { travelerKits } = await loadPaneData("PlayerBoy");
    assert.deepEqual(Object.keys(travelerKits).sort(), ["Anemo", "Pyro"]);
  });

  it("asks for no element kits for anyone else", async () => {
    const asked = serve((path) =>
      path.includes("/character-kit/") ? kit("Solo") : 404,
    );
    assert.deepEqual((await loadPaneData("Solo")).travelerKits, {});
    assert.equal(asked.length, 2);
  });
});
