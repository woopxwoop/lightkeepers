// After a file edit: format the files it touched. `.prettierignore` still applies.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { editedPaths, readPayload, root } from "./lib.mjs";

// A patch can also delete or move files.
const paths = editedPaths(readPayload()).filter((path) =>
  existsSync(join(root, path)),
);
if (paths.length > 0) {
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
      ...paths,
    ],
    { cwd: root, encoding: "utf8" },
  );
  if (result.status !== 0) {
    // Usually a syntax error in the edit. Exit 2 shows it to the agent.
    console.error(
      `Prettier could not format ${paths.join(", ")}:\n${result.stderr}`,
    );
    process.exit(2);
  }
}
