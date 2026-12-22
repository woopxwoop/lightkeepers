import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { installerUrl } from "./app-release.ts";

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
