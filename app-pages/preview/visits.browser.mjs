// Run with node --test app-pages/preview/visits.browser.mjs alongside pnpm app:dev --port 5286.
import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { chromium } from "@playwright/test";

let browser;
before(async () => (browser = await chromium.launch()));
after(() => browser.close());

/** Opens the app on the planner. `window.site` changes, holds or fails what the site answers. */
async function start(t, { query = "", ...first } = {}) {
  const page = await browser.newPage({
    viewport: { width: 1040, height: 700 },
  });
  t.after(() => page.close());
  page.setDefaultTimeout(10_000);
  const body = '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>';
  await page.route("https://**", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body }),
  );
  await page.addInitScript((first) => {
    const site = (window.site = {
      change: {},
      hold: false,
      fail: false,
      held: [],
      asked: [],
      heard: {},
    });
    Object.assign(site, first);
    Object.defineProperty(document, "hidden", { get: () => !!site.hidden });
    let bridge;
    Object.defineProperty(window, "__TAURI__", {
      get: () => bridge,
      set(value) {
        bridge = value;
        const { invoke } = value.core;
        const { listen } = value.event;
        value.event.listen = (name, hear) => {
          site.heard[name] = hear;
          return listen(name, hear);
        };
        value.core.invoke = async (name, args) => {
          site.asked.push(name);
          const answer = await invoke(name, args);
          if (name === "view") site.view = structuredClone(answer.view);
          if (!/^(characters|achievements|character_builds)$/.test(name))
            return answer;
          const changed = site.change[name]?.(answer) ?? answer;
          if (site.hold) await new Promise((done) => site.held.push(done));
          if (site.fail) throw "Couldn't reach Lightkeepers.";
          return changed;
        };
      },
    });
    site.release = () => {
      site.hold = false;
      site.held.splice(0).forEach((done) => done());
    };
    site.see = (change) =>
      site.heard.changed({ payload: Object.assign(site.view, change) });
  }, first);
  await page.goto("http://localhost:5286/" + query);
  await page.locator("#planner").waitFor({ state: "attached" });
  return page;
}
/** Opens Characters, on Furina or nobody picked. */
async function open(t, pick = true) {
  const page = await start(t, { query: "?page=characters" });
  await page.getByText("No builds yet.").waitFor();
  if (!pick) return page;
  await page.getByRole("button", { name: /^Furina, level/ }).click();
  await page.locator("#characters .mains").waitFor();
  return page;
}
const go = (page, value) =>
  page.evaluate(
    (value) => document.querySelector(`header [value="${value}"]`).click(),
    value,
  );
/** Long enough for an answer to arrive and be drawn. */
const rest = (page) => page.waitForTimeout(350);
/** Counts changes under `main` from here on. */
const watch = (page, main) =>
  page.evaluate((main) => {
    window.changes = [];
    new MutationObserver((all) =>
      window.changes.push(
        ...all.map(({ type, target }) => `${type} ${target.className ?? ""}`),
      ),
    ).observe(document.querySelector(main), {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
    });
  }, main);

test("coming back with the same data changes nothing on either page", async (t) => {
  const page = await open(t);
  // Away from the open character, and left there.
  await page.evaluate(
    () => (document.querySelector("#characters .scroll").scrollTop = 1e4),
  );
  const top = () =>
    page.evaluate(
      () => document.querySelector("#characters .scroll").scrollTop,
    );
  const was = await top();
  await go(page, "achievements");
  await page.locator("#achievements .row").first().waitFor();
  for (const [there, main] of [
    ["characters", "#characters > *"],
    ["achievements", "#achievements > .body"],
  ]) {
    await go(page, there === "characters" ? "achievements" : "characters");
    await rest(page);
    await watch(page, main.replace(/ >.*/, ""));
    await page.evaluate(() => (site.asked = []));
    await go(page, there);
    // In the same frame, before any answer.
    assert.ok(await page.locator(main).first().isVisible(), there);
    await rest(page);
    assert.ok((await page.evaluate(() => site.asked)).includes(there));
    // The shell shows and hides the page itself.
    const changes = await page.evaluate(() => window.changes);
    assert.deepEqual(
      changes.filter((change) => change !== "attributes "),
      [],
      there,
    );
    if (there === "characters") assert.equal(await top(), was);
  }
});

test("a change shows, and keeps the character, goal editor, focus and scroll", async (t) => {
  const page = await open(t, false);
  // The strongest is open.
  const strongest = await page.locator("#characters h2").first().innerText();
  await page.evaluate(
    () => (document.querySelector("#characters .scroll").scrollTop = 120),
  );
  const last = page.locator("#characters .tile").nth(20);
  await last.evaluate((tile) => tile.focus({ preventScroll: true }));
  const focused = await last.getAttribute("aria-label");
  await page.evaluate(() => {
    site.change.characters = (answer) => {
      // The one with the focus moves to the top, and others past it.
      const [name] = document.activeElement.ariaLabel.split(",");
      const row = answer.characters.find((c) => c.name === name);
      row.progress.level = 91;
      for (const c of answer.characters.slice(0, 6))
        if (c.progress && c !== row) c.progress.level = 1;
      return answer;
    };
  });
  const top = () =>
    page.evaluate(
      () => document.querySelector("#characters .scroll").scrollTop,
    );
  const was = await top();
  assert.ok(was > 0);
  await page.evaluate(() =>
    site.see({ roster: { ...site.view.roster, synced_at: 1 } }),
  );
  await page.getByRole("button", { name: /level 91/ }).waitFor();
  await rest(page);
  assert.equal(
    await page.locator("#characters h2").first().innerText(),
    strongest,
  );
  assert.equal(
    (await page.evaluate(() => document.activeElement.ariaLabel)).split(",")[0],
    focused.split(",")[0],
  );
  assert.equal(await top(), was);

  await page.getByRole("button", { name: /^Nahida, level/ }).click();
  await page.getByRole("button", { name: "Edit goal" }).click();
  await page.getByRole("heading", { name: "Edit goal" }).waitFor();
  await page.evaluate(() => {
    site.change.characters = (answer) => {
      for (const c of answer.characters) if (c.progress) c.progress.level = 42;
      return answer;
    };
    site.see({ roster: { ...site.view.roster, synced_at: 2 } });
  });
  await page.getByRole("button", { name: /^Nahida, level 42/ }).waitFor();
  assert.ok(await page.getByRole("heading", { name: "Edit goal" }).isVisible());
});

test("achievements that move leave the list where it was", async (t) => {
  const page = await open(t);
  await go(page, "achievements");
  const rows = page.locator("#achievements .rows");
  await rows.locator(".row").nth(10).waitFor();
  await rows.evaluate((list) => (list.scrollTop = 200));
  const at = await rows.evaluate((list) => list.scrollTop);
  assert.ok(at > 0);
  await page.evaluate(() => {
    site.change.achievements = (answer) => {
      const { todo } = answer.achievements;
      todo.push(...todo.splice(0, 6));
      todo[0].name = "Now first";
      return answer;
    };
    site.see({ roster: { ...site.view.roster, synced_at: 1 } });
  });
  await page.getByText("Now first").waitFor({ state: "attached" });
  await rest(page);
  assert.equal(await rows.evaluate((list) => list.scrollTop), at);
});

test("a failed refresh keeps the data under the usual hint", async (t) => {
  const page = await open(t);
  const hint = page.locator("#characters .owned");
  assert.match(await hint.innerText(), /owned/);
  await go(page, "achievements");
  await page.locator("#achievements .row").first().waitFor();
  await page.evaluate(() => (site.fail = true));
  await go(page, "characters");
  await page
    .locator("#characters .owned", {
      hasText: "Offline. This may be out of date.",
    })
    .waitFor();
  assert.ok(await page.locator("#characters .mains").isVisible());
  await go(page, "achievements");
  await page
    .locator("#achievements .note", {
      hasText: "Offline. This may be out of date.",
    })
    .waitFor();
  assert.ok(await page.locator("#achievements .row").first().isVisible());
  await page.evaluate(() => (site.fail = false));
  await go(page, "characters");
  await page
    .locator("#characters .owned", { hasText: /\d owned|of \d+ owned/ })
    .waitFor();
});

test("old Builds that can't be read again say so too", async (t) => {
  const page = await open(t);
  await go(page, "achievements");
  await page.evaluate(() => {
    const now = Date.now;
    Date.now = () => now() + 2 * 3_600_000;
    site.change.character_builds = () => {
      throw "Couldn't reach Lightkeepers.";
    };
  });
  await go(page, "characters");
  await page
    .locator("#characters .owned", {
      hasText: "Offline. This may be out of date.",
    })
    .waitFor();
  assert.ok(await page.locator("#characters .mains").isVisible());
});

for (const [what, change] of [
  ["signing out", { has_key: false, uid: null }],
  [
    "another game UID",
    {
      uid: 600000002,
      status: { kind: "uploading" },
      roster: { uid: 600000002, characters: 1, weapons: 1, artifacts: 1, synced_at: null },
    },
  ],
]) {
  test(`${what} clears both pages, and a late answer stays out`, async (t) => {
    const page = await open(t);
    await go(page, "achievements");
    await page.locator("#achievements .row").first().waitFor();
    await page.evaluate(() => (site.hold = true));
    await go(page, "characters");
    await rest(page);
    assert.equal(await page.evaluate(() => site.held.length), 1);
    const left = () =>
      page.locator("#characters .tile, #achievements .row").count();
    assert.ok((await left()) > 0);
    await page.evaluate(async (change) => {
      site.see(change);
      await new Promise(requestAnimationFrame);
    }, change);
    assert.equal(await left(), 0);
    await page.evaluate(() => site.release());
    await rest(page);
    assert.equal(await left(), 0);

    // The new account's own roster arrives.
    await page.evaluate(() => {
      site.change.characters = (answer) => ({
        ...answer,
        characters: answer.characters.slice(0, 3),
      });
      site.see({
        has_key: true,
        uid: 600000002,
        status: { kind: "done" },
        roster: { uid: 600000002, characters: 1, weapons: 1, artifacts: 1, synced_at: 9 },
      });
    });
    await page.locator("#characters .tile").first().waitFor();
    assert.equal(await page.locator("#characters .tile").count(), 3);
  });
}

const asked = (page, name = "characters") => page.evaluate((name) => site.asked.filter((one) => one === name).length, name);
const tiles = (page) => page.locator("#characters .tile");
/** Opens Characters, and counts its tiles before any answer can arrive. */
const visit = (page) =>
  page.evaluate(() => {
    document.querySelector('header [value="account"]').click();
    return document.querySelectorAll("#characters .tile").length;
  });

test("starting reads Characters and Builds once, after the planner, for the first visit", async (t) => {
  const page = await start(t);
  await page.waitForFunction(() => site.asked.includes("character_builds"));
  await rest(page);
  const order = await page.evaluate(() => site.asked);
  assert.ok(order.indexOf("tracking") < order.indexOf("characters"));
  assert.deepEqual([await asked(page), await asked(page, "character_builds")], [1, 1]);
  assert.ok(await page.locator("#characters").isHidden());
  assert.ok((await visit(page)) > 20);
  await page.getByText("No builds yet.").waitFor();
});

test("a visit during the read ahead shares it", async (t) => {
  const page = await start(t, { hold: true });
  await page.waitForFunction(() => site.held.length === 1);
  await visit(page);
  await rest(page);
  assert.equal(await asked(page), 1);
  await page.evaluate(() => site.release());
  await tiles(page).first().waitFor();
  assert.equal(await asked(page), 1);
});

test("nothing is read ahead without a key, or while the window is hidden", async (t) => {
  const away = await start(t, { query: "?state=no-key" });
  const page = await start(t, { hidden: true });
  await rest(page);
  await rest(page);
  assert.equal(await asked(away), 0);
  assert.equal(await asked(page), 0);
  for (const hidden of [false, true, false]) {
    await page.evaluate((hidden) => {
      site.hidden = hidden;
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
    await rest(page);
    await rest(page);
  }
  assert.equal(await asked(page), 1);
});

test("a failed read ahead says nothing, and the visit reads again", async (t) => {
  const page = await start(t, { fail: true });
  await page.waitForFunction(() => site.asked.includes("characters"));
  await rest(page);
  assert.equal(await asked(page), 1);
  await visit(page);
  await page.getByText("Couldn't reach Lightkeepers").waitFor();
  assert.equal(await asked(page), 2);
  await page.evaluate(() => (site.fail = false));
  await page.getByRole("button", { name: "Try again" }).click();
  await tiles(page).first().waitFor();
});

test("another game UID during the read ahead keeps the old account out", async (t) => {
  const page = await start(t, { hold: true });
  await page.waitForFunction(() => site.held.length === 1);
  const next = { uid: 600000002, roster: { uid: 600000002, characters: 1, weapons: 1, artifacts: 1, synced_at: null }, status: { kind: "uploading" } };
  await page.evaluate((next) => {
    site.see(next);
    site.release();
  }, next);
  await rest(page);
  assert.equal(await visit(page), 0);
  await rest(page);
  assert.equal(await tiles(page).count(), 0);
  assert.equal(await asked(page), 1);
  await page.evaluate((next) => site.see({ ...next, roster: { ...next.roster, synced_at: 9 }, status: { kind: "done" } }), next);
  await tiles(page).first().waitFor();
  assert.equal(await asked(page), 2);
});
