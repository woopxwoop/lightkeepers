// Run with node --test app-pages/preview/audit.browser.mjs alongside pnpm app:dev --port 5286.
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "@playwright/test";

test("Audit queues one add behind a pending Planner edit even on a double click", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.addInitScript(() => {
    let bridge;
    Object.defineProperty(window, "__TAURI__", {
      get: () => bridge,
      set(value) {
        bridge = value;
        const core = value.core;
        const invoke = core.invoke;
        const pending = new Promise((resolve) => (window.release = resolve));
        window.edits = [];
        core.invoke = async (name, args) => {
          if (name === "edit_goal") {
            window.edits.push(args.edit.edit);
            if (window.edits.length === 1) await pending;
          }
          return invoke(name, args);
        };
      },
    });
  });
  await page.goto("http://localhost:5286/");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Star Nahida").click();
  await button("Audit").click();
  const add = button("Add to Goals");
  await add.waitFor();
  assert.ok(await add.isEnabled());
  await add.evaluate((button) => {
    button.click();
    button.click();
    window.release();
  });
  await page.waitForFunction(() => window.edits.includes("audit"));
  await page.getByText("In Goals", { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.edits.slice(1)), ["audit"]);
});
