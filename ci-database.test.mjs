/**
 * The database test runs unless a PR into develop surely can't affect it.
 *
 * Run: pnpm exec tsx --test ci-database.test.mjs
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  changedFiles,
  databaseReason,
  DATABASE_TEST_PATHS,
  isDatabaseTestPath,
} from "./ci-database.mjs";
import {
  importsOf,
  loadSourceFiles,
  resolveSpec,
} from "./src/lib/architecture-rules.ts";

const pr = (base, changed) =>
  databaseReason({ event: "pull_request", base, changed });

describe("databaseReason", () => {
  it("skips a PR into develop that changes nothing the test uses", () => {
    assert.equal(pr("develop", ["docs/ui.md", "src/lib/pulls-page.ts"]), null);
  });

  it("runs for one file the test uses among others", () => {
    for (const file of [
      "src/lib/pulls/pity.ts",
      "src/routes/api/pulls/+server.ts",
      "migrations/0099_new.sql",
      "pnpm-lock.yaml",
      ".github/workflows/playwright.yml",
    ]) {
      assert.equal(pr("develop", ["docs/ui.md", file]), file);
    }
  });

  it("runs for every PR into main and outside PRs", () => {
    assert.ok(pr("main", ["docs/ui.md"]));
    assert.ok(databaseReason({ event: "push", changed: ["docs/ui.md"] }));
  });

  it("runs when the changed files are unknown", () => {
    assert.ok(pr("develop", null));
    assert.ok(pr("develop", []));
  });
});

describe("DATABASE_TEST_PATHS", () => {
  it("holds only paths that exist", () => {
    const missing = DATABASE_TEST_PATHS.filter((file) => !existsSync(file));
    assert.deepEqual(missing, []);
  });

  it("covers everything the tests import", () => {
    const sources = new Map(
      loadSourceFiles(import.meta.dirname).map((file) => [file.path, file]),
    );
    const seen = new Set();
    const queue = [...sources.keys()].filter((file) =>
      file.endsWith(".db.test.ts"),
    );
    assert.ok(queue.length >= 2);
    while (queue.length > 0) {
      const file = queue.pop();
      if (seen.has(file)) continue;
      seen.add(file);
      const source = sources.get(file);
      assert.ok(source, `${file} not found`);
      for (const { spec } of importsOf(source)) {
        const target = resolveSpec(file, spec);
        if (target) queue.push(target.replace(/\.js$/, ".ts"));
      }
    }
    assert.ok(seen.size > 5);
    assert.deepEqual(
      [...seen].filter((file) => !isDatabaseTestPath(file)),
      [],
    );
  });
});

describe("changedFiles", () => {
  const git = (cwd, ...args) =>
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@t", ...args],
      {
        cwd,
        stdio: "pipe",
      },
    );

  it("lists what a merge brings in, or null when it can't", () => {
    const cwd = mkdtempSync(path.join(tmpdir(), "ci-database-"));
    const commit = (file) => {
      writeFileSync(path.join(cwd, file), file);
      git(cwd, "add", ".");
      git(cwd, "commit", "-qm", file);
    };
    try {
      git(cwd, "init", "-q", "-b", "develop");
      commit("first");
      assert.equal(changedFiles(cwd), null);
      git(cwd, "switch", "-qc", "pr");
      commit("dé pr");
      git(cwd, "switch", "-q", "develop");
      commit("on-develop");
      git(cwd, "merge", "-q", "--no-ff", "-m", "merge", "pr");
      assert.deepEqual(changedFiles(cwd), ["dé pr"]);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });
});
