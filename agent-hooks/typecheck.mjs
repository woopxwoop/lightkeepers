// Before the agent finishes: run the same steps as `pnpm check`.
//
// Each state of the code is checked once. Turns that change no code are free,
// and an agent that cannot fix an error can still stop by editing nothing more.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { root } from "./lib.mjs";

const cacheDir = join(root, "node_modules/.cache/agent-hooks");
const stateFile = join(cacheDir, "typecheck");
const CHECKED = ["*.ts", "*.js", "*.mjs", "*.svelte", "*.json"];

function git(...args) {
  return execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
}

function fingerprint() {
  const hash = createHash("sha256");
  hash.update(git("rev-parse", "HEAD"));
  hash.update(git("diff", "HEAD", "--", ...CHECKED));
  const untracked = git(
    ...["ls-files", "--others", "--exclude-standard", "-z", "--", ...CHECKED],
  );
  for (const path of untracked.split("\0").filter(Boolean)) {
    hash.update(path).update(readFileSync(join(root, path)));
  }
  return hash.digest("hex");
}

function run(script, ...args) {
  return spawnSync(process.execPath, [join(root, script), ...args], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

const current = fingerprint();
const previous = existsSync(stateFile) ? readFileSync(stateFile, "utf8") : "";
if (previous === `${current} pass`) process.exit(0);
if (previous === `${current} fail`) {
  console.log(
    JSON.stringify({
      systemMessage: "Typecheck is still failing (pnpm check).",
    }),
  );
  process.exit(0);
}

let result = run("node_modules/@sveltejs/kit/svelte-kit.js", "sync");
if (result.status === 0) {
  result = run(
    "node_modules/svelte-check/bin/svelte-check",
    ...["--tsconfig", "./tsconfig.json", "--threshold", "error"],
  );
}

const passed = result.status === 0;
mkdirSync(cacheDir, { recursive: true });
writeFileSync(stateFile, `${current} ${passed ? "pass" : "fail"}`);
if (!passed) {
  const output = `${result.stdout}${result.stderr}`.trim().slice(-6000);
  console.error(
    "`pnpm check` fails. Fix errors your changes caused. If one was there " +
      `before or is not yours to fix, say so instead.\n\n${output}`,
  );
  process.exit(2);
}
