import { test, expect, type Page } from "@playwright/test";
import { attachBattles } from "./battle-data";
import { installApiMocks } from "./helpers";

const NO_BATTLES = { wins: [], reads: [] };

const SLOTS = ["flower", "plume", "sands", "goblet", "circlet"];

/** 150 artifacts (more than one step of tiles) and three weapons. */
const GOOD = {
  format: "GOOD",
  version: 2,
  source: "test",
  characters: [
    {
      key: "Bennett",
      level: 80,
      constellation: 6,
      ascension: 6,
      talent: { auto: 1, skill: 8, burst: 10 },
    },
  ],
  weapons: [
    {
      key: "SapwoodBlade",
      level: 90,
      ascension: 6,
      refinement: 5,
      location: "Bennett",
      lock: true,
    },
    {
      key: "SkywardHarp",
      level: 40,
      ascension: 2,
      refinement: 1,
      location: "",
      lock: false,
    },
    {
      key: "CoolSteel",
      level: 1,
      ascension: 0,
      refinement: 1,
      location: "",
      lock: false,
    },
  ],
  artifacts: Array.from({ length: 150 }, (_, i) => ({
    setKey: i < 5 ? "NoblesseOblige" : "EmblemOfSeveredFate",
    slotKey: SLOTS[i % 5],
    level: i < 5 ? 20 : i % 20,
    rarity: 5,
    mainStatKey: ["hp", "atk", "enerRech_", "pyro_dmg_", "critRate_"][i % 5],
    location: i < 5 ? "Bennett" : "",
    lock: false,
    substats: [
      { key: "critDMG_", value: 21.8 },
      { key: "eleMas", value: 40 },
    ],
  })),
};

for (const [size, width] of [
  ["desktop", 1280],
  ["phone", 390],
] as const)
  for (const signedIn of [false, true])
    test(`an empty bag offers the app and a file, ${signedIn ? "signed in" : "signed out"} on ${size}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      await installApiMocks(page);
      if (signedIn) await attachBattles(page, NO_BATTLES);
      await page.goto("/inventory");
      const main = page.getByRole("main");
      await expect(
        main.getByText("No weapons or artifacts imported yet."),
      ).toBeVisible();
      await expect(
        main.getByText(
          signedIn
            ? /^Log in to Genshin with the Lightkeepers Desktop App open\.$/
            : /^\s*Sign in here, then log in to Genshin with the Lightkeepers Desktop App\s+open\.\s*$/,
        ),
      ).toBeVisible();
      const app = main.getByRole("link", { name: "Get the desktop app" });
      const file = main.getByRole("link", {
        name: "Upload a GOOD file in Settings",
      });
      await expect(app).toHaveAttribute("href", "/app");
      await expect(file).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(0);
      await file.click();
      await expect(page).toHaveURL(/\/settings/);
      await expect(
        page.getByLabel("GOOD file", { exact: true }),
      ).toBeAttached();
    });

/** Follow the nav to check the in-memory copy before any reload. */
async function openInventory(page: Page, storageFull = false): Promise<void> {
  await installApiMocks(page);
  await page.goto("/settings", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.getByLabel("GOOD file", { exact: true }).setInputFiles({
    name: "good.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(GOOD)),
  });
  await expect(page.getByText(/^Imported \d+ owned character/)).toBeVisible();
  if (storageFull)
    await expect(
      page.getByText(/Weapons and artifacts couldn't be saved/),
    ).toBeVisible();
  await page.evaluate(() => {
    const link = document.createElement("a");
    link.href = "/inventory";
    document.body.append(link);
    link.click();
    link.remove();
  });
  await expect(page.getByRole("heading", { name: "Inventory" })).toBeVisible();
}

const tiles = (page: Page) =>
  page.getByRole("list", { name: /^(Artifacts|Weapons)$/ }).getByRole("button");
const pane = (page: Page) =>
  page.getByRole("region", { name: "Selected item" });

test("filters narrow the grid and a pick shows beside it", async ({ page }) => {
  await openInventory(page);
  await expect(pane(page)).toContainText("Noblesse Oblige");
  await expect(pane(page)).toContainText("Equipped on Bennett");
  await expect(pane(page)).toContainText("4780");

  await page.getByRole("button", { name: "Circlet, 30" }).click();
  await expect(tiles(page)).toHaveCount(30);
  await page.getByRole("button", { name: "Not equipped" }).click();
  await expect(tiles(page)).toHaveCount(29);
  await expect(page).toHaveURL(/show=circlet/);

  await tiles(page).nth(3).click();
  await expect(tiles(page).nth(3)).toHaveAttribute("aria-pressed", "true");
  await expect(pane(page)).toContainText("Not equipped");
});

test("weapons sort best first and show their passive", async ({ page }) => {
  await openInventory(page);
  await page.getByRole("button", { name: /^Weapons/ }).click();
  await expect(tiles(page)).toHaveCount(3);
  await expect(tiles(page).first()).toHaveAccessibleName(/^Skyward Harp/);
  await page.getByRole("button", { name: /^Sapwood Blade/ }).click();
  await expect(pane(page)).toContainText("Passive at R5");
});

test("a long bag loads the rest on scroll", async ({ page }) => {
  await openInventory(page);
  await expect(tiles(page)).toHaveCount(120);
  await tiles(page).last().scrollIntoViewIfNeeded();
  await expect(tiles(page)).toHaveCount(150);
});

test("on a phone the pick opens a sheet that Back closes", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openInventory(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await tiles(page).first().click();
  await expect(page.getByRole("dialog")).toContainText("Noblesse Oblige");
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(tiles(page).first()).toBeVisible();

  // Closing with X steps off the sheet's entry too, so one Back leaves.
  for (let i = 0; i < 2; i++) {
    await tiles(page).nth(i).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Close" })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/inventory$/);
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/settings/);
});
test("guest gear survives a reload", async ({ page }) => {
  await openInventory(page);
  await page.reload();
  await expect(
    page.getByRole("button", { name: /Artifacts 150/ }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /Weapons 3/ })).toBeVisible();
});

test("a full browser warns the guest and keeps the import in this tab", async ({
  page,
}) => {
  const at = { level: 1, ascension: 0 };
  const talents = { normal: 1, skill: 1, burst: 1 };
  const goals = [
    {
      id: "c",
      kind: "character",
      name_id: "Bennett",
      start: { ...at, talents },
      target: { level: 90, ascension: 6, talents },
    },
    {
      id: "w",
      kind: "weapon",
      weapon_id: 15501,
      start: at,
      target: { level: 90, ascension: 6 },
    },
  ];
  await page.route("**/api/upgrade-costs*", (r) =>
    r.fulfill({
      json: { characters: [], weapons: [{ id: 15501, name: "Skyward Harp" }] },
    }),
  );
  await page.addInitScript((goals) => {
    const key = "lk:goals:guest";
    if (localStorage.getItem(key)) return;
    const data = { version: 1, goals, selectedId: null };
    const server = { state: "unseen" };
    localStorage.setItem(
      key,
      JSON.stringify({ v: 1, data, dirty: false, server }),
    );
  }, goals);
  await page.addInitScript(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("lk:inventory:guest:"))
        throw new DOMException("Full", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  await openInventory(page, true);
  await expect(pane(page)).toContainText("Noblesse Oblige");
  // The character was saved, so its goal moves. The weapon wasn't.
  const starts = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("lk:goals:guest")!).data.goals.map(
        (goal: { start: { level: number } }) => goal.start.level,
      ),
    );
  await expect.poll(starts).toEqual([80, 1]);
  await page.reload();
  await expect(
    page.getByText("No weapons or artifacts imported yet."),
  ).toBeVisible();
  await expect(page.getByText(/From your last GOOD file/)).toHaveCount(0);
});

test("moving a guest roster to an account leaves no gear on sign-out", async ({
  page,
}) => {
  await openInventory(page);
  let signedIn = true;
  const posts: Record<string, unknown>[] = [];
  await page.route("**/api/auth/get-session*", (r) =>
    r.fulfill({
      json: signedIn
        ? {
            user: { id: "u1", name: "Test", email: "test@example.com" },
            session: { userId: "u1", id: "s1" },
          }
        : null,
    }),
  );
  await page.route("**/api/calculator-goals", (r) =>
    r.fulfill({ json: { account: "u1", goals: null, rev: null } }),
  );
  await page.route("**/api/roster", (r) => {
    if (r.request().method() === "POST") posts.push(r.request().postDataJSON());
    return r.fulfill({
      json: { account: "u1", roster: null, rev: posts.length ? "r1" : null },
    });
  });
  await page.reload();
  await expect
    .poll(() =>
      page.evaluate(
        () => JSON.parse(localStorage.getItem("lk:roster:guest")!).data.length,
      ),
    )
    .toBe(0);
  await expect(
    page.getByText("No weapons or artifacts imported yet."),
  ).toBeVisible();
  await expect.poll(() => posts.length).toBeGreaterThan(0);
  for (const post of posts) {
    expect(post).not.toHaveProperty("weapons");
    expect(post).not.toHaveProperty("artifacts");
  }
  signedIn = false;
  await page.reload();
  await expect(
    page.getByText("No weapons or artifacts imported yet."),
  ).toBeVisible();
});

test("rejecting a guest import after reload discards its gear", async ({
  page,
}) => {
  await installApiMocks(page);
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Choose file" })).toBeEnabled();
  // Another tab saved since this tab last read the roster.
  await page.evaluate(() => {
    const key = "lk:roster:guest";
    const slot = JSON.parse(localStorage.getItem(key)!);
    slot.data = [{ name_id: "Yelan", isOwned: true }];
    localStorage.setItem(key, JSON.stringify(slot));
  });
  await page.getByLabel("GOOD file", { exact: true }).setInputFiles({
    name: "good.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(GOOD)),
  });
  const saved = page.getByRole("button", { name: "Use saved" });
  await expect(saved).toBeVisible();
  await page.reload();
  await saved.click();
  await expect(saved).toHaveCount(0);
  await page.goto("/inventory");
  await expect(
    page.getByText("No weapons or artifacts imported yet."),
  ).toBeVisible();
});
test("a refused roster write cannot replace the last saved gear", async ({
  page,
}) => {
  await openInventory(page);
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Choose file" })).toBeEnabled();
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "lk:roster:guest")
        throw new DOMException("Full", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  await page.getByLabel("GOOD file", { exact: true }).setInputFiles({
    name: "replacement.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ ...GOOD, artifacts: [], weapons: [] }),
    ),
  });
  await expect(page.getByRole("alert")).toBeVisible();
  await page.goto("/inventory");
  await expect(pane(page)).toContainText("Noblesse Oblige");
});

test("rejecting a competing import restores the saved roster's gear", async ({
  page,
}) => {
  await openInventory(page);
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Choose file" })).toBeEnabled();
  await page.evaluate(() => {
    const key = "lk:roster:guest";
    const slot = JSON.parse(localStorage.getItem(key)!);
    slot.data = [{ name_id: "Yelan", isOwned: true }];
    localStorage.setItem(key, JSON.stringify(slot));
  });
  await page.getByLabel("GOOD file", { exact: true }).setInputFiles({
    name: "replacement.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ ...GOOD, artifacts: [], weapons: [] }),
    ),
  });
  const saved = page.getByRole("button", { name: "Use saved" });
  await expect(saved).toBeVisible();
  await page.reload();
  await saved.click();
  await expect(saved).toHaveCount(0);
  await page.goto("/inventory");
  await expect(pane(page)).toContainText("Noblesse Oblige");
});
