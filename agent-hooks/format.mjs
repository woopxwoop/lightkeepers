// After a file edit: format that file. `.prettierignore` still applies.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { readPayload, repoPath, root } from "./lib.mjs";

const path = repoPath(readPayload().tool_input?.file_path);
if (path) {
  const result = spawnSync(
    process.execPath,
    [
      join(root, "node_modules/prettier/bin/prettier.cjs"),
      "--write",
      "--ignore-unknown",
      "--no-color",
      "--end-of-line=auto",
      "--log-level=error",
      "--",
      path,
    ],
    { cwd: root, encoding: "utf8" },
  );
  if (result.status !== 0) {
    // Usually a syntax error in the edit. Exit 2 shows it to the agent.
    console.error(`Prettier could not format ${path}:\n${result.stderr}`);
    process.exit(2);
  }
}
