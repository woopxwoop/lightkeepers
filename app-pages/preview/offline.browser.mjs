// Run with node --test app-pages/preview/offline.browser.mjs alongside pnpm app:dev --port 5286.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { chromium } from "@playwright/test";
import { random } from "../src/random.ts";

let browser;
before(async () => (browser = await chromium.launch()));
after(() => browser.close());

/** Opens the planner. `app.hear` gives it events, and `app.quiet` leaves out the preview's own. */
async function open(t, query = "") {
  const page = await browser.newPage({
    viewport: { width: 1040, height: 700 },
  });
  t.after(() => page.close());
  page.setDefaultTimeout(10_000);
  const body = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';
  await page.route("https://**", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body }),
  );
  await page.addInitScript(() => {
    const app = (window.app = { quiet: false, hear: {}, last: {}, reads: 0 });
    let bridge;
    Object.defineProperty(window, "__TAURI__", {
      get: () => bridge,
      set(value) {
        bridge = value;
        const { invoke } = value.core;
        const { listen } = value.event;
        value.event.listen = (name, hear) => {
          app.hear[name] = (payload) =>
            hear({ payload: structuredClone(payload) });
          return listen(name, (event) => {
            if (app.quiet) return;
            app.last[name] = structuredClone(event.payload);
            hear(event);
          });
        };
        value.core.invoke = async (name, args) => {
          if (name === "tracking" && args.selection === null) app.reads++;
          const answer = await invoke(name, args);
          if (name === "view") app.view = structuredClone(answer.view);
          return answer;
        };
      },
    });
    app.see = (change) => app.hear.changed(Object.assign(app.view, change));
    /** One `tracking` event, with the preview's goals unless it says otherwise. */
    app.track = (change) => app.hear.tracking({ ...app.goals, ...change });
    app.fails = (more) =>
      app.track({
        goals: null,
        offline: true,
        note: "Couldn't load goals.",
        ...more,
      });
  });
  await page.goto("http://localhost:5286/" + query);
  return page;
}

/** With goals, and from then on only what the test sends. */
async function ready(t) {
  const page = await open(t);
  await page.getByRole("button", { name: "Star Nahida" }).waitFor();
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    app.quiet = true;
    app.goals = app.last.tracking;
  });
  return page;
}
const bar = (page) => page.locator("#planner .head > .bar");
const message = (page) => page.locator("#planner .alone h1");
const again = (page) =>
  page.locator("#planner").getByRole("button", { name: "Try again" });

test("the bar shows exactly while the site didn't answer last time, in any order", async (t) => {
  const page = await ready(t);
  const below = random(7);
  const events = Array.from({ length: 400 }, () => [below(7), below(3)]);
  const wrong = await page.evaluate(async (events) => {
    const shown = () => ({
      bar: !!document.querySelector("#planner .head > .bar"),
      alone: !!document.querySelector("#planner .alone"),
      time:
        document.querySelector("#planner .head > .bar p")?.textContent ?? "",
      said:
        document
          .querySelector("#planner")
          .textContent.split("Couldn't reach Lightkeepers").length - 1,
    });
    let [goals, offline, outdated, time] = [true, false, false, undefined];
    for (const [i, [kind, when]] of events.entries()) {
      const read_at = [undefined, null, 1_800_000_000 + i * 3600][when];
      if (kind === 0)
        app.track({ goals: null, note: "Loading goals...", read_at });
      if (kind === 1 || kind === 2) app.fails({ read_at });
      if (kind === 3) app.track({ read_at });
      if (kind === 4) app.track({ goals: [], read_at });
      if (kind === 5) app.see({ outdated: (outdated = !outdated) });
      if (kind === 6) {
        app.see({ has_key: false });
        app.see({ has_key: true });
        [goals, offline] = [false, false];
      }
      if (kind >= 1 && kind <= 4) [offline, time] = [kind < 3, read_at];
      if (kind === 3 || kind === 4) goals = kind === 3;
      await new Promise((done) => setTimeout(done));
      const now = shown();
      const bar = offline && !outdated && goals;
      const alone = !goals && (offline || outdated);
      const said = offline && !outdated ? 1 : 0;
      if (
        now.bar !== bar ||
        now.alone !== alone ||
        now.said !== said ||
        (bar && !!now.time !== !!time)
      )
        return { i, kind, offline, outdated, goals, time, now };
    }
  }, events);
  assert.equal(wrong, undefined);
});

test("Try again asks the app once, waits for the site, and the bar stays until it answers", async (t) => {
  const page = await ready(t);
  // As an app that is already installed: it doesn't say when.
  await page.evaluate(() => app.fails({ read_at: undefined }));
  assert.equal((await bar(page).locator("p").innerText()).trim(), "");
  // The button keeps its place at the end of the bar.
  const [whole, end] = [
    await bar(page).boundingBox(),
    await again(page).boundingBox(),
  ];
  assert.ok(whole.x + whole.width - end.x - end.width < 8);
  const before = await page.evaluate(() => app.reads);
  await again(page).click();
  assert.equal(await page.evaluate(() => app.reads), before + 1);
  await page.evaluate(() =>
    app.track({ goals: null, note: "Loading goals..." }),
  );
  assert.ok(await again(page).isDisabled());
  await page.evaluate(() => app.fails());
  assert.ok(await again(page).isEnabled());
  await again(page).click();
  await page.evaluate(() => app.track({}));
  await bar(page).waitFor({ state: "detached" });
});

test("without goals there is one message and no counts", async (t) => {
  const page = await open(t, "?state=offline-empty");
  await message(page).waitFor();
  const said = await page.locator("#planner").innerText();
  assert.equal(said.split("Couldn't").length - 1, 1);
  assert.doesNotMatch(said, /\d/);
  assert.ok(await again(page).isEnabled());
});

test("an outdated app says only to update, with goals and without", async (t) => {
  const page = await ready(t);
  const update = page
    .locator("#planner")
    .getByText("Update the app to see the latest.");
  for (const goals of [undefined, []]) {
    await page.evaluate((goals) => {
      if (goals) app.track({ goals });
      app.see({ outdated: true });
      app.fails({ read_at: 1_800_000_000 });
    }, goals);
    await update.waitFor();
    assert.equal(await update.count(), 1);
    assert.equal((await bar(page).count()) + (await again(page).count()), 0);
  }
});

test("a lost change is named once, and not after the site is back", async (t) => {
  const page = await ready(t);
  // The preview takes 200 ms to save the first, so the second is still waiting.
  await page.getByRole("button", { name: "Star Nahida" }).click();
  await page.getByRole("button", { name: "Star Neuvillette" }).click();
  await page.evaluate(() => app.fails());
  await bar(page).waitFor();
  assert.equal(
    await page
      .locator("#planner")
      .getByText("Couldn't reach Lightkeepers")
      .count(),
    1,
  );
  await page.evaluate(() => app.track({}));
  await bar(page).waitFor({ state: "detached" });
  assert.equal(
    await page
      .locator("#planner")
      .getByText("Couldn't reach Lightkeepers")
      .count(),
    0,
  );
});

test("a change that fails while offline still says so", async (t) => {
  const page = await open(t, "?state=edit-offline");
  await page.getByRole("button", { name: "Star Nahida" }).click();
  await bar(page).getByText("Couldn't change this goal. Try again.").waitFor();
});
