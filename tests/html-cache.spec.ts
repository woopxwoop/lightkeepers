import { test, expect } from "@playwright/test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { PRODUCTION_BUILD } from "./helpers";

test("the production adapter serves archived files referenced by old HTML", async ({
  request,
}) => {
  test.skip(!PRODUCTION_BUILD, "Vite serves development modules");
  const root = "data/immutable";
  await mkdir(root, { recursive: true });
  const dir = await mkdtemp(join(root, "retired-"));
  try {
    for (const file of ["old.js", "old.css"]) {
      await writeFile(join(dir, file), file);
      const res = await request.get(
        "/_app/immutable/" + basename(dir) + "/" + file,
      );
      expect(res.status()).toBe(200);
      expect(await res.text()).toBe(file);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("only anonymous documents get the Cloudflare HTML policy", async ({
  request,
}) => {
  const edge = "cloudflare-cdn-cache-control";
  const home = await request.get("/");
  expect(home.headers()[edge]).toBe("max-age=300, stale-while-revalidate=3600");
  expect(home.headers()["cache-control"]).toBe("no-cache");
  const session = await request.get("/", {
    headers: { cookie: "better-auth.session_token=invalid" },
  });
  expect(session.headers()[edge]).toBeUndefined();
  expect(session.headers()["cache-control"]).toBe("private, no-store");
  expect((await request.get("/api/static")).headers()[edge]).toBeUndefined();
});
