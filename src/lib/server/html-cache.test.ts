import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { retiredAsset, setHtmlCache } from "./html-cache.ts";

const edge = "Cloudflare-CDN-Cache-Control";
function page() {
  return new Response(null, {
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

it("only gives Cloudflare permission to reuse anonymous HTML", () => {
  const response = page();
  setHtmlCache(response, "GET", false, false);
  assert.equal(
    response.headers.get(edge),
    "max-age=300, stale-while-revalidate=3600",
  );
  assert.equal(response.headers.get("cache-control"), "no-cache");
});

for (const reason of ["signed in", "session cookie", "set-cookie"]) {
  it("keeps HTML private for " + reason, () => {
    const response = page();
    if (reason === "set-cookie") response.headers.set("Set-Cookie", "test=1");
    setHtmlCache(
      response,
      "GET",
      reason === "signed in",
      reason === "session cookie",
    );
    assert.equal(response.headers.get(edge), null);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  });
}

it("leaves existing policies, errors, non-GET and data responses alone", () => {
  for (const header of ["Cache-Control", "CDN-Cache-Control"]) {
    const response = page();
    response.headers.set(header, "private");
    setHtmlCache(response, "GET", false, false);
    assert.equal(response.headers.get(header), "private");
    assert.equal(response.headers.get(edge), null);
  }
  for (const [response, method] of [
    [page(), "POST"],
    [Response.json({}), "GET"],
    [
      new Response(null, {
        status: 503,
        headers: { "content-type": "text/html" },
      }),
      "GET",
    ],
  ] as const) {
    setHtmlCache(response, method, false, false);
    assert.equal(response.headers.get(edge), null);
    assert.equal(response.headers.get("cache-control"), null);
  }
});

it("serves retired chunks and styles only within the archive", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "lk-assets-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, "immutable");
  await mkdir(join(root, "chunks"), { recursive: true });
  await writeFile(join(dir, "outside.js"), "secret");
  await writeFile(join(root, "chunks", "old.js.map"), "source");
  const load = (file: string, method = "GET") =>
    retiredAsset("/_app/immutable/" + file, method, root);
  for (const ext of ["js", "css"]) {
    const file = "chunks/old." + ext;
    await writeFile(join(root, file), "old");
    const response = await load(file);
    assert.equal(await response?.text(), "old");
    assert.equal(
      response?.headers.get("content-type"),
      ext === "js" ? "text/javascript" : "text/css",
    );
    assert.equal((await load(file, "HEAD"))?.body, null);
    assert.equal(await load(file, "POST"), undefined);
  }
  for (const path of ["../outside.js", "chunks/old.js.map", "missing.js"])
    assert.equal(await load(path), undefined);
});
