import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it } from "node:test";
import { loadAbyssForecast } from "./abyss-forecast.ts";

const realFetch = globalThis.fetch;
const realError = console.error;
let server: Server | undefined;

afterEach(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
  server?.closeAllConnections();
  server?.close();
  server = undefined;
});

describe("loadAbyssForecast", () => {
  it("gives up on a body that stalls after its headers", async () => {
    console.error = () => {};
    server = createServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.write('{"afterVersion":');
    });
    await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    globalThis.fetch = (_url, init) =>
      realFetch(`http://127.0.0.1:${port}/`, init);

    const started = Date.now();
    assert.equal(await loadAbyssForecast(64, 200), null);
    assert.ok(Date.now() - started < 5_000);
  });

  it("returns null for a malformed file", async () => {
    console.error = () => {};
    globalThis.fetch = async () => Response.json({ teams: [] });
    assert.equal(await loadAbyssForecast(64), null);
  });
});
