import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const root = fileURLToPath(new URL(".", import.meta.url));
const require = createRequire(import.meta.url);
const [directory, ...extra] = process.argv.slice(2);
if (process.platform !== "win32" || !directory || extra.length) {
  throw new Error(
    "On Windows, run node package-battle-chronicle.mjs <new-directory>.",
  );
}

const output = resolve(directory);
const browserExecutable = chromium.executablePath();
if (!statSync(browserExecutable, { throwIfNoEntry: false })?.isFile()) {
  throw new Error(
    "Install the pinned Chromium with pnpm exec playwright install chromium first.",
  );
}
mkdirSync(dirname(output), { recursive: true });
// Not recursive: this fails when the directory already exists.
mkdirSync(output);

execFileSync(
  process.execPath,
  [
    require.resolve("typescript/bin/tsc"),
    "--ignoreConfig",
    "--strict",
    "--target",
    "es2024",
    "--module",
    "nodenext",
    "--types",
    "node",
    "--rootDir",
    root,
    "--outDir",
    output,
    "refresh-battle-chronicle.ts",
  ],
  { cwd: root, stdio: "inherit" },
);

let dependency = require;
for (const name of ["@playwright/test", "playwright", "playwright-core"]) {
  const manifest = dependency.resolve(`${name}/package.json`);
  cpSync(dirname(manifest), join(output, "node_modules", name), {
    recursive: true,
  });
  dependency = createRequire(manifest);
}

const browser = dirname(dirname(browserExecutable));
cpSync(browser, join(output, "browsers", basename(browser)), {
  recursive: true,
});
cpSync(process.execPath, join(output, "node.exe"));
cpSync(
  join(dirname(realpathSync(process.execPath)), "LICENSE"),
  join(output, "Node-LICENSE.txt"),
);
writeFileSync(
  join(output, "package.json"),
  JSON.stringify(
    {
      private: true,
      type: "module",
      imports: { "#lib/*": "./src/lib/*" },
    },
    null,
    2,
  ) + "\n",
);
writeFileSync(
  join(output, "refresh.cmd"),
  [
    "@echo off",
    "setlocal",
    'set "PLAYWRIGHT_BROWSERS_PATH=%~dp0browsers"',
    '"%~dp0node.exe" "%~dp0refresh-battle-chronicle.js" %*',
    "exit /b %ERRORLEVEL%",
    "",
  ].join("\r\n"),
);
