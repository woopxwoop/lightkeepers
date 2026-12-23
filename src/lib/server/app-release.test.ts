import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, it, mock } from "node:test";
import { fetchInstaller, installerUrl } from "./app-release.ts";

const DOWNLOADS =
  "https://github.com/woopxwoop/lightkeepers-sync-releases/releases/download";
const manifest = (url: unknown) => ({
  version: "1.0.0",
  platforms: { "windows-x86_64": { url, signature: "x" } },
});

describe("installerUrl", () => {
  it("reads the Windows installer", () => {
    const url = `${DOWNLOADS}/v1.0.0/Lightkeepers.Desktop.App_1.0.0_x64-setup.exe`;
    assert.equal(installerUrl(manifest(url)), url);
  });

  it("refuses anything that isn't an installer from our releases", () => {
    for (const bad of [
      null,
      "nope",
      {},
      { platforms: {} },
      manifest(undefined),
      manifest(5),
      manifest("not a url"),
      manifest(`${DOWNLOADS}/v1.0.0/latest.json`),
      manifest(`${DOWNLOADS}/v1.0.0/latest.json#setup.exe`),
      manifest(`${DOWNLOADS}/v1.0.0/latest.json?a=setup.exe`),
      manifest("https://example.com/setup.exe"),
      manifest("https://github.com/someone/else/releases/download/v1/a.exe"),
      manifest(
        `${DOWNLOADS}/../../../../someone/else/releases/download/v1/a.exe`,
      ),
      manifest(DOWNLOADS.replace("github.com", "github.com@example.com")),
    ]) {
      assert.throws(() => installerUrl(bad));
    }
  });
});

describe("fetchInstaller", () => {
  afterEach(() => mock.restoreAll());

  it("reads the installer from the newest release", async () => {
    const url = `${DOWNLOADS}/v1.0.0/App_1.0.0_x64-setup.exe`;
    const asked: string[] = [];
    mock.method(globalThis, "fetch", async (input: string) => {
      asked.push(input);
      return Response.json(manifest(url));
    });

    assert.equal(await fetchInstaller(), url);
    assert.deepEqual(asked, [
      DOWNLOADS.replace("/download", "/latest/download/latest.json"),
    ]);
  });

  it("fails when there's no release", async () => {
    mock.method(
      globalThis,
      "fetch",
      async () => new Response("Not Found", { status: 404 }),
    );
    await assert.rejects(fetchInstaller(), /HTTP 404/);
  });

  it("gives up when the file stops partway", { timeout: 5000 }, async (t) => {
    const server = createServer((_, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.write("{");
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    t.after(() => {
      server.closeAllConnections();
      server.close();
    });
    const { port } = server.address() as AddressInfo;
    const real = globalThis.fetch;
    mock.method(globalThis, "fetch", (_: string, init?: RequestInit) =>
      real(`http://127.0.0.1:${port}`, init),
    );

    await assert.rejects(fetchInstaller(300), { name: "AbortError" });
  });
});
