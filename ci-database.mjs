/**
 * Whether this CI run needs a Postgres for `pulls-store.db.test.ts`.
 *
 * Playwright.yml runs it before installing anything, so it uses Node only. A
 * PR into develop that touches nothing the test depends on goes without. When
 * anything is unclear, the test runs.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** What the test depends on. A folder ends in "/". */
export const DATABASE_TEST_PATHS = [
  ".github/workflows/playwright.yml",
  "ci-database.mjs",
  "migrations/",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "src/lib/account-header.ts",
  "src/lib/pulls/",
  "src/lib/server/account-deletion.ts",
  "src/lib/server/pool.ts",
  "src/lib/server/pulls-store.db.test.ts",
  "src/lib/server/pulls-store.ts",
  "src/lib/server/transaction.ts",
  "src/lib/server/validation/core.ts",
  "src/lib/server/validation/pulls.ts",
  "src/lib/testing/prng.ts",
  "src/routes/api/pulls/",
];

export const isDatabaseTestPath = (file) =>
  DATABASE_TEST_PATHS.some((path) =>
    path.endsWith("/") ? file.startsWith(path) : file === path,
  );

/** Why the database is needed, or null. `changed` is null when not known. */
export function databaseReason({ event, base, changed }) {
  if (event !== "pull_request") return "not a pull request";
  if (base !== "develop") return `a pull request into ${base}`;
  if (!changed?.length) return "changed files unknown";
  return changed.find(isDatabaseTestPath) ?? null;
}

/** HEAD is the PR merged into its base, so its first parent is the base. */
export function changedFiles(cwd) {
  try {
    return execFileSync(
      "git",
      ["diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD"],
      { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    )
      .split("\0")
      .filter(Boolean);
  } catch {
    return null;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const reason = databaseReason({
    event: process.env.GITHUB_EVENT_NAME,
    base: process.env.GITHUB_BASE_REF,
    changed: changedFiles(),
  });
  console.log(reason ? `Database test runs: ${reason}` : "No database test.");
  if (!reason) appendFileSync(process.env.GITHUB_ENV, "SKIP_DATABASE_TEST=1\n");
}
