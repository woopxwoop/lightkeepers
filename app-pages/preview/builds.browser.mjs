// Run with node --test app-pages/preview/builds.browser.mjs alongside pnpm app:dev --port 5286.
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "@playwright/test";

test("Builds switches between a character's builds and leaves everyone else alone", async (t) => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto("http://localhost:5286/?page=characters");
  const panel = page.getByRole("tabpanel", { name: "Builds" });
  const builds = panel.getByRole("group", { name: "Build", exact: true });
  const pressed = builds.getByRole("button", { pressed: true });
  const open = (name) => page.getByRole("button", { name: new RegExp(`^${name}, level`) }).click();
  const has = (name) => panel.getByRole("img", { name, exact: true }).count();
  const cards = () => panel.locator(".invest h4").allInnerTexts();

  await open("Raiden Shogun");
  await builds.waitFor();
  assert.deepEqual(await builds.getByRole("button").allInnerTexts(), ["Hyperbloom", "Burst damage"]);
  // She wears the second one.
  assert.equal(await pressed.innerText(), "Burst damage");
  assert.equal(await has("Dragon's Bane"), 0);
  assert.ok((await cards()).some((title) => title.startsWith("Constellations")));
  await builds.getByRole("button", { name: "Hyperbloom" }).click();
  assert.equal(await pressed.innerText(), "Hyperbloom");
  assert.equal(await has("Dragon's Bane"), 1);

  // The pick stays while the character is open, and isn't passed on to the next.
  await page.getByRole("tab", { name: "You" }).click();
  await page.getByRole("tab", { name: "Builds" }).click();
  assert.equal(await pressed.innerText(), "Hyperbloom");
  // Nobody knows what Cyno wears, so he opens on the first.
  await open("Cyno");
  await page.getByRole("heading", { name: "Cyno" }).waitFor();
  await builds.waitFor();
  assert.equal(await pressed.innerText(), "Dendro and Lunar");

  // By keyboard, to a build without sims: its guide, and no numbers.
  await builds.getByRole("button", { name: "Stellar-Conduct" }).press("Enter");
  assert.equal(await pressed.innerText(), "Stellar-Conduct");
  assert.deepEqual(await cards(), ["Talents"]);
  assert.equal(await panel.getByText(/^\+[\d.]+%$/).count(), 0);
  assert.ok(await panel.locator(".tile").count());

  // An answer without separate builds.
  await open("Furina");
  await panel.getByRole("heading", { name: "Weapons" }).waitFor();
  assert.equal(await builds.count(), 0);
});
