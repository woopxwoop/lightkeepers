import { test, expect, type Locator, type Page } from "@playwright/test";
import { installApiMocks, THEATER_NOW } from "./helpers";

const openCharacter = (page: Page) => new URL(page.url()).searchParams.get("c");

async function gotoCharacters(page: Page) {
  await installApiMocks(page);
  await page.goto("/characters", { waitUntil: "domcontentloaded" });
  await expect(page.locator('[id^="card-"]').first()).toBeVisible();
  await page.waitForLoadState("networkidle");
}

test("arrow keys step through characters and Escape closes", async ({
  page,
}) => {
  await gotoCharacters(page);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => openCharacter(page)).not.toBeNull();
  const first = openCharacter(page);

  await page.keyboard.press("ArrowRight");
  await expect.poll(() => openCharacter(page)).not.toBe(first);

  await page.keyboard.press("Escape");
  await expect.poll(() => openCharacter(page)).toBeNull();
});

test("keys in a dialog leave the characters behind it alone", async ({
  page,
}) => {
  await gotoCharacters(page);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => openCharacter(page)).not.toBeNull();
  const open = openCharacter(page);

  const dialog = page.getByRole("dialog", { name: "Farming itinerary" });
  await page.getByRole("button", { name: "Farm today", exact: true }).click();
  await expect(dialog).toBeVisible();

  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(openCharacter(page)).toBe(open);
});

for (const how of ["Escape", "backdrop"] as const) {
  test(`closing a character with ${how} leaves no dead Back press`, async ({
    page,
  }) => {
    await installApiMocks(page);
    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    await gotoCharacters(page);
    const cards = page.locator("a.card");

    for (let i = 0; i < 3; i++) {
      await cards.nth(i).click();
      await expect.poll(() => openCharacter(page)).not.toBeNull();
      if (how === "Escape") await page.keyboard.press("Escape");
      else await page.locator(".drawer-backdrop").dispatchEvent("click");
      await expect.poll(() => openCharacter(page)).toBeNull();
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/settings$/);
  });
}

test("closing a character keeps filters set while it was open", async ({
  page,
}) => {
  await gotoCharacters(page);
  await page.locator("a.card").first().click();
  await expect.poll(() => openCharacter(page)).not.toBeNull();
  const search = page
    .getByRole("searchbox")
    .or(page.getByPlaceholder(/search/i));
  await search.first().fill("ben");
  await expect(page).toHaveURL(/q=ben/);
  await search.first().blur();
  await page.locator(".drawer-backdrop").dispatchEvent("click");
  await expect.poll(() => openCharacter(page)).toBeNull();
  await expect(search.first()).toHaveValue("ben");
  await expect(page).toHaveURL(/q=ben/);
});

test("a first visit gets the roster tip, a saved roster doesn't", async ({
  page,
}) => {
  await gotoCharacters(page);
  await expect(page.getByRole("button", { name: /Edit roster/ })).toBeVisible();
  await expect(page.locator("#roster-tip")).toHaveCount(0);

  // Clear the seeded roster once. A later reload must keep the new save.
  await page.evaluate(() => {
    localStorage.removeItem("charactersOwned");
    localStorage.setItem("lk:roster:guest", "{}");
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.locator("#roster-tip")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Edit roster 0 \/ [1-9]/ }),
  ).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    const tip = (await page.locator("#roster-tip").boundingBox())!;
    expect(tip.x).toBeGreaterThanOrEqual(0);
    expect(tip.x + tip.width).toBeLessThanOrEqual(width);
    const filters = page.getByRole("button", { name: /^Filters/ });
    await filters.click();
    await expect(page.locator("#roster-tip")).toBeHidden();
    await page.locator(".chip", { hasText: "Hydro" }).click();
    await filters.click();
    await expect(page.locator("#roster-tip")).toBeVisible();
  }
  await page.getByRole("button", { name: "Start editing" }).click();
  await expect(page.locator('[id^="card-"][aria-pressed=true]')).toHaveCount(0);
  await page.locator("#card-Bennett").click();
  await page
    .getByRole("button", { name: "Save 1 change", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Edit roster 1 \/ / }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: /Edit roster 1 \/ / }),
  ).toBeVisible();
});

test("leaving with unsaved roster edits asks first", async ({ page }) => {
  await gotoCharacters(page);
  await page.getByRole("button", { name: /Edit roster/ }).click();
  await page.locator("button.card").first().click();
  const inventory = page.getByRole("link", { name: "Inventory" }).first();

  let asked = "";
  page.once("dialog", (dialog) => {
    asked = dialog.message();
    void dialog.dismiss();
  });
  await inventory.click();
  await expect.poll(() => asked).toContain("without saving");
  await expect(page.getByText("Save 1 change")).toBeVisible();
  await expect(page).toHaveURL(/\/characters/);

  page.once("dialog", (dialog) => void dialog.accept());
  await inventory.click();
  await expect(page).toHaveURL(/\/inventory/);
});

test("a modified arrow key is left to the browser", async ({ page }) => {
  await gotoCharacters(page);
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => openCharacter(page)).not.toBeNull();
  const open = openCharacter(page);

  // Whether the page cancelled the key is what decides if Back still works.
  const cancelled = await page.evaluate(() => {
    const press = new KeyboardEvent("keydown", {
      key: "ArrowRight",
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(press);
    return press.defaultPrevented;
  });
  expect(cancelled).toBe(false);
  await page.waitForTimeout(200);
  expect(openCharacter(page)).toBe(open);
});

/** One simulated team: 100K at its 2-cost baseline, 200K at 4 cost. */
const SIM_KEYS = ["Furina", "Yelan", "Zhongli", "Albedo"];
function simAt(cost: number, dps: number, kind: string) {
  return {
    state_key: `${kind}-${cost}`,
    label: kind,
    kind,
    cost,
    dps,
    characters: SIM_KEYS.map((key) => ({
      key,
      cons: 0,
      weapon: { key: "FavoniusSword", refinement: 1, level: 90 },
    })),
  };
}

async function mockFurina(page: Page, name = "Furina") {
  await installApiMocks(page);
  await page.route("**/api/character-kit/**", (route) =>
    route.fulfill({
      json: {
        name_id: name,
        name,
        title: "Endless Solo of Solitude",
        element: "Hydro",
        is_traveler: false,
        skills: [],
        passives: [],
        constellations: [],
        assets: { namecard: "UI_NameCardPic_Furina_P" },
      },
    }),
  );
  await page.route("**/api/character-summary/**", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.route("**/api/investment", (route) =>
    route.fulfill({
      json: {
        teams: [
          {
            version: 1,
            team_key: "furina-team",
            team_name: "Furina team",
            baseline_cost: 2,
            characters: SIM_KEYS,
            results: [
              simAt(2, 100_000, "baseline"),
              simAt(4, 200_000, "vertical"),
            ],
          },
        ],
      },
    }),
  );
}

test("Builds says which teammate or reaction an artifact set needs", async ({
  page,
}) => {
  await mockFurina(page, "Yelan");
  const set = (key: string) => ({ key, count: 4, teams: 1, pct_vs_best: [0] });
  await page.route("**/api/character-summary/**", (route) =>
    route.fulfill({
      json: {
        key: "Yelan",
        upToDate: true,
        weapons: [],
        sets: [{ key: "EmblemOfSeveredFate", count: 4, teams: 1 }],
        set_ranking: [
          set("EmblemOfSeveredFate"),
          set("MarechausseeHunter"),
          set("SilkenMoonsSerenade"),
        ],
        main_stats: { sands: [], goblet: [], circlet: [] },
      },
    }),
  );
  await page.goto("/characters?c=Yelan");
  const drawer = page.getByRole("tabpanel", { name: "Builds" });
  await expect(
    drawer.getByRole("heading", { name: "Furina teams" }),
  ).toBeVisible();
  await expect(
    drawer.getByRole("heading", { name: "Lunar teams" }),
  ).toBeVisible();
  await expect(
    drawer.getByRole("heading", { name: "Artifact sets" }),
  ).toBeVisible();
  // Neither the sims nor the game list any stats here, so our guide's show.
  await expect(drawer.locator(".main-stat-value").first()).toContainText("HP%");
  await expect(drawer.getByText("No substat data yet.")).toHaveCount(0);
});

test("Builds adds the guide's main stats after the sims' and marks them", async ({
  page,
}) => {
  await mockFurina(page, "Zhongli");
  await page.route("**/api/character-summary/**", (route) =>
    route.fulfill({
      json: {
        key: "Zhongli",
        upToDate: true,
        weapons: [],
        sets: [{ key: "EmblemOfSeveredFate", count: 4, teams: 1 }],
        main_stats: {
          sands: [{ key: "atk_", teams: 1 }],
          goblet: [{ key: "geo_dmg_", teams: 1 }],
          circlet: [{ key: "critRate_", teams: 1 }],
        },
        substat_rolls_liquid: {
          teams: 1,
          ranked: [{ key: "critDMG_", mean: 3 }],
        },
        build_examples: [
          {
            weapon: { key: "FavoniusLance" },
            main_stats: { circlet: "critRate_" },
          },
        ],
      },
    }),
  );
  await page.goto("/characters?c=Zhongli");
  const drawer = page.getByRole("tabpanel", { name: "Builds" });
  const stats = drawer.locator(".main-stat-value");
  // His shield guide excludes the sims' ATK% and Geo DMG.
  await expect(stats.nth(0)).toHaveText(/^\s*HP%/);
  await expect(stats.nth(1)).toHaveText(/^\s*HP%/);
  await expect(stats.last()).toHaveText(
    /^\s*CRIT Rate \(Favonius\)\s*\/\s*HP%/,
  );
  // Only the guide's are marked, and say where they come from.
  await expect(stats.last().getByRole("button")).toHaveCount(1);
  const added = stats.last().getByRole("button", { name: "HP%" });
  await expect(added).toHaveClass(/marked/);
  await added.hover();
  await expect(
    page.getByText("From our guide").filter({ visible: true }),
  ).toHaveCount(1);

  const chips = drawer.locator(".substat-row button");
  await expect(chips).toHaveCount(2);
  await expect(chips.first()).toHaveAccessibleName("HP%");
  await expect(chips.first()).toHaveClass(/marked-pick/);
  // The sims' CRIT DMG is excluded, and CRIT Rate is only for Favonius.
  await expect(chips.last()).toHaveAccessibleName("CRIT Rate (Favonius)");
  await expect(chips.last()).not.toHaveClass(/marked-pick/);
});

test("Builds marks the guide's main stats after the game's own", async ({
  page,
}) => {
  await mockFurina(page, "Nefer");
  await page.route("**/api/character-summary/**", (route) =>
    route.fulfill({
      json: {
        key: "Nefer",
        weapons: [],
        sets: [],
        main_stats: { sands: [], goblet: [], circlet: [] },
        game_build: {
          sets: [],
          main_stats: { sands: [], goblet: [], circlet: ["critDMG_"] },
          substats: ["critDMG_", "enerRech_", "eleMas"],
        },
      },
    }),
  );
  await page.goto("/characters?c=Nefer");
  const drawer = page.getByRole("tabpanel", { name: "Builds" });
  const circlet = drawer.locator(".main-stat-value").last();
  await expect(circlet.getByRole("button")).toHaveCount(3);
  await expect(
    circlet.getByRole("button", { name: "CRIT DMG" }),
  ).not.toHaveClass(/marked/);
  await expect(
    circlet.getByRole("button", { name: "Elemental Mastery" }),
  ).toHaveClass(/marked/);
  // The game's substat is highlighted for the main stat our guide added.
  const chips = drawer.locator(".substat-row");
  await expect(
    chips.getByRole("button", { name: "Elemental Mastery" }),
  ).toHaveClass(/is-main/);
  await expect(
    chips.getByRole("button", { name: "Energy Recharge" }),
  ).not.toHaveClass(/is-main/);
});

test("Builds keeps less recommended sets and weapons apart, after the rest", async ({
  page,
}) => {
  await mockFurina(page, "Vesna");
  await page.route("**/api/character-summary/**", (route) =>
    route.fulfill({
      json: {
        key: "Vesna",
        upToDate: true,
        weapons: [],
        sets: [],
        main_stats: { sands: [], goblet: [], circlet: [] },
        game_build: { sets: [], main_stats: {}, substats: [] },
        guide_weapons: [
          ...[
            "BeyondTheChrysalis",
            "Absolution",
            "LightOfFoliarIncision",
            "Azurelight",
            "MistsplitterReforged",
            "UrakuMisugiri",
            "PrimordialJadeCutter",
            "NewBough",
          ].map((key) => ({ key })),
          { key: "FinaleOfTheDeep", fallback: true },
        ],
      },
    }),
  );
  await page.goto("/characters?c=Vesna");
  const drawer = page.getByRole("tabpanel", { name: "Builds" });
  // Our guide's three less recommended sets, with no sims to go by.
  const usable = drawer.getByRole("heading", { name: "Also usable" });
  await expect(usable).toHaveCount(1);
  const tiles = drawer
    .locator(".side-group")
    .filter({ has: page.getByRole("heading", { name: "Also usable" }) })
    .getByRole("button");
  await expect(tiles).toHaveCount(3);
  await expect(tiles.first().locator("img").first()).toHaveCSS(
    "opacity",
    "0.55",
  );

  // Usable weapons wait behind the button that counts them.
  await drawer.getByRole("button", { name: "Show all 9 weapons" }).click();
  await expect(usable).toHaveCount(2);
  await drawer.getByRole("button", { name: "Show fewer weapons" }).click();
  await expect(usable).toHaveCount(1);
});

test("Builds switches between a character's builds, each with its own picks", async ({
  page,
}) => {
  await mockFurina(page, "Mavuika");
  await page.route("**/api/character-kit/**", (route) => {
    const name = new URL(route.request().url()).pathname.split("/").pop()!;
    return route.fulfill({
      json: {
        name_id: name,
        name,
        title: "",
        element: "Pyro",
        is_traveler: false,
        skills: [],
        passives: [],
        constellations: [],
        assets: { namecard: "UI_NameCardPic_Furina_P" },
      },
    });
  });
  const main_stats = { sands: [], goblet: [], circlet: [] };
  const own = (...weapons: string[]) => ({
    weapons: weapons.map((key) => ({ key, teams: 2 })),
    sets: [],
    main_stats,
  });
  await page.route("**/api/character-summary/**", (route) =>
    route.fulfill({
      json: {
        key: "Mavuika",
        upToDate: true,
        ...own("SerpentSpine", "TidalShadow", "MailedFlower"),
        builds: [
          { id: "on-field", name: "On-field damage", ...own("SerpentSpine") },
          {
            id: "off-field",
            name: "Off-field support",
            ...own("TidalShadow", "MailedFlower"),
          },
        ],
      },
    }),
  );
  await page.goto("/characters?c=Mavuika");
  const drawer = page.getByRole("tabpanel", { name: "Builds" });
  const builds = drawer.getByRole("group", { name: "Build" });
  const weapons = drawer.locator(".equip-col").first();
  await expect(builds.getByRole("button", { pressed: true })).toHaveText(
    "On-field damage",
  );
  await expect(weapons.getByRole("button")).toHaveCount(1);

  await builds.getByRole("button", { name: "Off-field support" }).click();
  await expect(weapons.getByRole("button")).toHaveCount(2);

  // A step loads the character after it early, so the next one swaps in place.
  // Everyone has the same builds here, and each starts on their own first.
  const pressed = builds.getByRole("button", { pressed: true });
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => openCharacter(page)).not.toBe("Mavuika");
  const second = openCharacter(page);
  await page.waitForLoadState("networkidle");
  await builds.getByRole("button", { name: "Off-field support" }).click();
  await expect(pressed).toHaveText("Off-field support");
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => openCharacter(page)).not.toBe(second);
  await expect(pressed).toHaveText("On-field damage");
});

test("simulated teams rank by cost or at their baseline", async ({ page }) => {
  await mockFurina(page);
  await page.goto("/characters?c=Furina");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Teams & usage" }).click();
  await page.getByRole("button", { name: "Simulated" }).click();

  const team = page.getByRole("link", { name: /DPS$/ });
  await expect(team).toHaveAccessibleName(/200K DPS/);
  await expect(team).toHaveAttribute("href", "/teams/furina-team");
  // Nothing was simulated at 5, so it isn't offered.
  const cost = page.getByRole("group", { name: "Cost" });
  await expect(cost.getByRole("button")).toHaveText(["Baseline", "4"]);

  await cost.getByRole("button", { name: "Baseline" }).click();
  await expect(team).toHaveAccessibleName(/100K DPS/);
  await expect(team).toContainText("2 cost");
});

test("Escape in the character menu leaves the drawer open", async ({
  page,
}) => {
  await mockFurina(page);
  await page.goto("/characters?c=Furina");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Character actions" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  expect(openCharacter(page)).toBe("Furina");
});

test("a character's own page is server-rendered and saves edits", async ({
  page,
}) => {
  await mockFurina(page);
  const html = await (await page.request.get("/characters/Furina")).text();
  expect(html).toContain("Furina test title");

  await page.goto("/characters/Furina");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "You", exact: true }).click();
  const level = page.getByRole("textbox", { name: "Exact level" });
  await level.fill("77");
  await level.press("Enter");

  const save = page.getByRole("button", { name: "Save", exact: true });
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  await save.click();
  await expect(save).toHaveCount(0);

  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "You", exact: true }).click();
  await expect(level).toHaveValue("77");
});

test("level labels fit their buttons on small phones", async ({ page }) => {
  await mockFurina(page);
  await page.goto("/characters/Furina");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "You", exact: true }).click();
  await expect(
    page.getByRole("textbox", { name: "Exact level" }),
  ).toBeVisible();
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 700 });
    const tight = await page.locator(".level-chips button").evaluateAll((all) =>
      all.flatMap((button) => {
        const text = document.createRange();
        text.selectNodeContents(button);
        const spare =
          button.getBoundingClientRect().width -
          text.getBoundingClientRect().width;
        return spare < 2 ? [button.textContent] : [];
      }),
    );
    expect(tight, `at ${width}px`).toEqual([]);
  }
});

test("a narrow card keeps arrows clear of healing and damage stats", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await mockFurina(page);
  await page.addInitScript(() => localStorage.removeItem("charactersOwned"));
  const held = await holdRoster(page);
  held.read();
  await page.route("**/api/roster/artifacts", (route) =>
    route.fulfill({
      json: {
        artifacts: ["flower", "plume", "goblet"].map((slotKey, i) => ({
          slotKey,
          mainStatKey: ["hp", "atk", "hydro_dmg_"][i],
          setKey: "OceanHuedClam",
          rarity: 5,
          level: 20,
          location: "Furina",
          substats: [],
          lock: false,
        })),
      },
    }),
  );
  await page.goto("/characters/Furina");
  const tab = page.getByRole("tab", { name: "You", exact: true });
  const card = page.locator(".enka-wrap");
  await expect(async () => {
    await tab.click();
    await expect(card).toBeVisible({ timeout: 900 });
  }).toPass({ timeout: 18000 });
  await expect(
    card.locator(".row").filter({ hasText: "Healing Bonus" }),
  ).toContainText("15.0%");
  await expect(
    card.locator(".row").filter({ hasText: "Hydro DMG Bonus" }),
  ).toContainText("46.6%");
  await card.locator(".nudge-right").click();
  await expect(card.locator(".scroll-row")).toHaveClass(/more-left/);
  expect(
    await card.evaluate((el) => {
      const bottom = el.querySelector(".Card")!.getBoundingClientRect().bottom;
      return [...el.querySelectorAll(".nudge")].every(
        (button) => button.getBoundingClientRect().top >= bottom,
      );
    }),
  ).toBe(true);
});

/** Set Furina's level in the You tab of her own page. */
async function setLevel(page: Page, level: string) {
  const input = page.getByRole("textbox", { name: "Exact level" });
  await input.fill(level);
  await input.press("Enter");
}

/** Signed in, with roster reads and writes held until released. */
async function holdRoster(page: Page) {
  const held = { read: () => {}, write: () => {} };
  const read = new Promise<void>((done) => (held.read = done));
  const write = new Promise<void>((done) => (held.write = done));
  await page.route("**/api/auth/get-session*", (route) =>
    route.fulfill({
      json: {
        user: { id: "u1", name: "Test User", email: "test@example.com" },
        session: { id: "s1", userId: "u1" },
      },
    }),
  );
  await page.route("**/api/calculator-goals", (route) =>
    route.fulfill({ json: { account: "u1", rev: null, goals: null } }),
  );
  await page.route("**/api/roster", async (route) => {
    await (route.request().method() === "GET" ? read : write);
    await route.fulfill({
      json: {
        account: "u1",
        rev: "2026-01-01T00:00:00.000Z",
        roster: [
          {
            name_id: "Furina",
            isOwned: true,
            progress: {
              level: 65,
              ascension: 4,
              constellation: 0,
              talents: { normal: 1, skill: 1, burst: 1 },
              weapon: null,
            },
          },
        ],
      },
    });
  });
  return held;
}

for (const edit of ["newer", "undone", "saved"] as const) {
  const asks = edit !== "saved";
  test(`leaving during a save ${asks ? "asks" : "doesn't ask"} about ${edit} edits`, async ({
    page,
  }) => {
    await mockFurina(page);
    await page.addInitScript(() => localStorage.removeItem("charactersOwned"));
    const held = await holdRoster(page);
    await page.goto("/characters/Furina");
    // The first click can land before the page is interactive.
    const you = page.getByRole("tab", { name: "You", exact: true });
    await expect(async () => {
      await you.click();
      await expect(you).toHaveAttribute("aria-selected", "true", {
        timeout: 500,
      });
    }).toPass();
    // Editing waits for the stored roster, which would replace the edit.
    await expect(page.getByText("Loading roster…")).toBeVisible();
    await expect(page.getByLabel("Exact level")).toHaveCount(0);
    held.read();

    const original = await page.getByLabel("Exact level").inputValue();
    expect(original).not.toBe("77");
    await setLevel(page, "77");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saving...")).toBeVisible();
    if (edit === "newer") await setLevel(page, "66");
    if (edit === "undone") await setLevel(page, original);

    let asked = false;
    page.on("dialog", (dialog) => {
      asked = true;
      void dialog.dismiss();
    });
    await page
      .getByRole("main")
      .getByRole("link", { name: "Characters", exact: true })
      .click();
    if (asks) {
      await expect.poll(() => asked).toBe(true);
      await expect(page).toHaveURL(/\/characters\/Furina$/);
    } else {
      await expect(page).toHaveURL(/\/characters$/);
      expect(asked).toBe(false);
    }
    held.write();
  });
}

test("a save that nothing stored still counts as unsaved", async ({ page }) => {
  await mockFurina(page);
  await page.addInitScript(() => localStorage.removeItem("charactersOwned"));
  const held = await holdRoster(page);
  held.read();
  await page.route("**/api/roster", (route) =>
    route.request().method() === "GET"
      ? route.fallback()
      : route.fulfill({ status: 500, json: {} }),
  );
  await page.goto("/characters/Furina");
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "You", exact: true }).click();
  await setLevel(page, "77");
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Couldn't save — keep this tab/)).toBeVisible();
  await expect(page.getByLabel("Exact level")).toHaveValue("77");
  await expect(page.getByText("(1 changed)")).toBeVisible();

  let asked = false;
  page.on("dialog", (dialog) => {
    asked = true;
    void dialog.dismiss();
  });
  await page
    .getByRole("main")
    .getByRole("link", { name: "Characters", exact: true })
    .click();
  await expect.poll(() => asked).toBe(true);
});

for (const storage of ["works", "is full"] as const) {
  const asks = storage === "is full";
  test(`closing the tab during a save ${asks ? "asks" : "doesn't ask"} when storage ${storage}`, async ({
    page,
  }) => {
    await mockFurina(page);
    await page.addInitScript(() => localStorage.removeItem("charactersOwned"));
    const held = await holdRoster(page);
    held.read();
    await page.goto("/characters/Furina");
    await page.waitForLoadState("networkidle");
    await page.getByRole("tab", { name: "You", exact: true }).click();
    await setLevel(page, "77");
    if (asks) {
      await page.evaluate(() => {
        Storage.prototype.setItem = () => {
          throw new DOMException("full", "QuotaExceededError");
        };
      });
    }
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saving...")).toBeVisible();

    const prevented = await page.evaluate(
      () => !dispatchEvent(new Event("beforeunload", { cancelable: true })),
    );
    expect(prevented).toBe(asks);
    held.write();
  });
}

test("moving between two characters' own pages asks about unsaved edits", async ({
  page,
}) => {
  await mockFurina(page);
  await page.goto("/characters/Yelan");
  await page.waitForLoadState("networkidle");
  const crumb = page
    .getByRole("main")
    .getByRole("link", { name: "Characters", exact: true });
  await crumb.click();
  await page.locator("#card-Furina").click();
  await page.getByRole("link", { name: /full page/i }).click();
  await expect(page).toHaveURL(/\/characters\/Furina$/);
  await page.getByRole("tab", { name: "You", exact: true }).click();
  await setLevel(page, "77");

  let asked = false;
  page.on("dialog", (dialog) => {
    asked = true;
    void dialog.dismiss();
  });
  await page.evaluate(() => void setTimeout(() => history.go(-3)));
  await expect.poll(() => asked).toBe(true);
  await expect(page).toHaveURL(/\/characters\/Furina$/);
  await expect(page.getByLabel("Exact level")).toHaveValue("77");
});

for (const path of [
  "/",
  "/tools/abyss",
  "/tools/stygian",
  "/tools/theater",
  "/tools/abyss/summary",
  "/tools/stygian/summary",
  "/tools/audit",
  "/tools/pulls",
  "/tools/planner",
]) {
  test(`a new player can set up a roster from ${path}`, async ({ page }) => {
    if (path === "/tools/theater")
      await page.clock.install({ time: THEATER_NOW });
    await installApiMocks(page);
    await page.addInitScript(() => {
      localStorage.removeItem("charactersOwned");
      localStorage.setItem("lk:roster:guest", "{}");
    });
    await page.goto(path);
    // Abyss and Stygian show teams first, so their button also offers an import.
    const setup =
      path === "/tools/abyss" || path === "/tools/stygian"
        ? page.getByRole("link", { name: "Find my teams" })
        : page.locator('a[href="/characters?edit=1"]').first();
    await expect(setup).toBeVisible();
  });
}

test("a signed-in player with no saved roster also starts at zero", async ({
  page,
}) => {
  await installApiMocks(page);
  await page.addInitScript(() => {
    localStorage.removeItem("charactersOwned");
    localStorage.setItem("lk:roster:guest", "{}");
  });
  await page.route("**/api/auth/get-session*", (route) =>
    route.fulfill({
      json: {
        user: { id: "u1", name: "New Player", email: "new@example.com" },
        session: { id: "s1", userId: "u1" },
      },
    }),
  );
  await page.route("**/api/roster", (route) =>
    route.fulfill({ json: { account: "u1", rev: null, roster: null } }),
  );
  await page.route("**/api/calculator-goals", (route) =>
    route.fulfill({ json: { account: "u1", rev: null, goals: null } }),
  );
  await page.goto("/characters");
  await expect(page.locator("#roster-tip")).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Edit roster 0 \/ [1-9]/ }),
  ).toBeVisible();
});

for (const [path, message] of [
  ["/tools/pulls", /Matching your roster/],
  ["/tools/audit", /Checking your characters/],
] as const) {
  test(`${path} waits for a saved roster on a new device`, async ({ page }) => {
    await installApiMocks(page);
    await page.addInitScript(() => {
      localStorage.removeItem("charactersOwned");
      localStorage.setItem("lk:roster:guest", "{}");
    });
    const held = await holdRoster(page);
    const requested = page.waitForRequest("**/api/roster");
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await requested;
    const loading = page.getByText(message);
    await expect(loading).toBeVisible();
    await expect(page.getByText("Configure roster")).toHaveCount(0);
    held.read();
    await expect(loading).toHaveCount(0);
    await expect(page.getByText("Configure roster")).toHaveCount(0);
  });
}

for (const path of [
  "/characters",
  "/characters?edit=1",
  "/settings",
  "/tools/abyss",
  "/tools/stygian",
  "/tools/theater",
  "/tools/abyss/summary",
  "/tools/stygian/summary",
  "/tools/pulls",
  "/tools/audit",
]) {
  test(`${path} retries a failed first roster read`, async ({ page }) => {
    await installApiMocks(page);
    await page.addInitScript(() => {
      localStorage.removeItem("charactersOwned");
      localStorage.setItem("lk:roster:guest", "{}");
    });
    const held = await holdRoster(page);
    await page.route(
      "**/api/roster",
      (r) => r.fulfill({ status: 503, json: {} }),
      { times: 1 },
    );
    const initial = page.waitForResponse("**/api/roster");
    await page.goto(path, { waitUntil: "domcontentloaded" });
    expect((await initial).status()).toBe(503);
    if (path.endsWith("/summary"))
      await page.getByText("Owned", { exact: true }).click();
    const error = page.getByText("Couldn't load your roster.");
    await expect(error).toBeVisible();
    await expect(page.getByText("Configure roster")).toHaveCount(0);
    const retried = page.waitForResponse("**/api/roster");
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    held.read();
    expect((await retried).ok()).toBe(true);
    await expect(error).toHaveCount(0);
    await expect(page.getByText("Configure roster")).toHaveCount(0);
    if (path === "/characters") {
      const edit = page.getByRole("button", { name: /Edit roster [1-9]/ });
      await expect(edit).toBeVisible();
      await page.route("**/api/roster", (r) =>
        r.fulfill({ status: 503, json: {} }),
      );
      const failed = page.waitForResponse("**/api/roster");
      await page.reload();
      expect((await failed).status()).toBe(503);
      await expect(edit).toBeVisible();
      await expect(error).toHaveCount(0);
    }
  });
}

test("a failed roster read leaves public character cards and deep links available", async ({
  page,
}) => {
  await mockFurina(page);
  await holdRoster(page);
  await page.route("**/api/roster", (r) =>
    r.fulfill({ status: 503, json: {} }),
  );
  await page.goto("/characters?c=Furina");
  await expect(page.getByText("Couldn't load your roster.")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Builds" })).toBeVisible();
  await page.getByRole("tab", { name: "Kit" }).click();
  await expect(page.getByRole("tab", { name: "Kit" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: /Edit roster/ })).toHaveCount(
    0,
  );
  await page.locator("#card-Furina").click();
  await page.getByRole("tab", { name: "You", exact: true }).click();
  await expect(
    page.locator(".drawer").getByText("Couldn't load your roster."),
  ).toBeVisible();
});

test("cards say who isn't owned, and nothing for who is", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "charactersOwned",
      JSON.stringify([
        { name_id: "Bennett", isOwned: true },
        { name_id: "Furina", isOwned: false },
      ]),
    ),
  );
  await gotoCharacters(page);
  await expect(page.locator("#card-Furina")).toHaveAccessibleName(/not owned/);
  await expect(page.locator("#card-Bennett")).not.toHaveAccessibleName(
    /owned/i,
  );
});

/** Contrast between a chip's text and its own solid fill. */
const chipContrast = (chip: Locator) =>
  chip.evaluate((el) => {
    const light = (color: string) => {
      // The browser turns any color format into bytes.
      const draw = new OffscreenCanvas(1, 1).getContext("2d")!;
      draw.fillStyle = color;
      draw.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...draw.getImageData(0, 0, 1, 1).data]
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const { color, backgroundColor } = getComputedStyle(el);
    const [a, b] = [light(color), light(backgroundColor)];
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });

/** Pick every filter chip; each must turn into a readable solid fill. */
async function expectReadableChips(page: Page, count: number) {
  const chips = page.locator(".filters-panel .chip");
  await expect(chips).toHaveCount(count);
  for (const chip of await chips.all()) {
    const name = await chip.innerText();
    // Some start selected.
    if (!/chip-active/.test((await chip.getAttribute("class")) ?? ""))
      await chip.click();
    await expect(chip, name).toHaveClass(/chip-active/);
    await expect(chip, name).toHaveCSS("background-color", /^rgb\(/);
    await expect
      .poll(() => chipContrast(chip), { message: name })
      .toBeGreaterThan(4.5);
  }
}

test("selected filters stay readable", async ({ page }) => {
  // From 1024px the elements leave the panel for the toolbar.
  await page.setViewportSize({ width: 1000, height: 800 });
  await gotoCharacters(page);
  await page.getByRole("button", { name: /^Filters/ }).click();
  await expectReadableChips(page, 16);
});

for (const [what, themeColors] of Object.entries({
  // The same blue as Hydro.
  "their own background": { "background-color": "#5eb8f5" },
  "dark text on a light page": {
    "background-color": "#f0f0f0",
    "background-mid": "#ffffff",
    "foreground-color": "#202020",
    "foreground-mid": "#303030",
  },
})) {
  test(`selected filters stay readable with ${what}`, async ({ page }) => {
    await page.addInitScript(
      (colors) =>
        localStorage.setItem(
          "displayPreferences",
          JSON.stringify({ themeColors: colors }),
        ),
      themeColors,
    );
    // Characters' filters, then the weapon ones.
    await page.setViewportSize({ width: 1000, height: 800 });
    await gotoCharacters(page);
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.style.getPropertyValue("--background-color"),
        ),
      )
      .toBe(themeColors["background-color"]);
    await page.getByRole("button", { name: /^Filters/ }).click();
    await expectReadableChips(page, 16);
    await page.goto("/tools/planner", { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /add/i }).first().click();
    const picker = page.getByRole("dialog");
    await picker.getByText("Weapon", { exact: true }).click();
    await picker.getByRole("button", { name: /^Filters/ }).click();
    await expectReadableChips(page, 8);
  });
}

test("element buttons filter from the toolbar on wide screens", async ({
  page,
}) => {
  await gotoCharacters(page);
  const elements = page.getByRole("group", { name: "Element" });
  const filters = page.getByRole("button", { name: /^Filters/ });
  const hydro = elements.getByRole("button", { name: "Hydro" });
  await expect(elements.getByRole("button")).toHaveCount(7);
  await expect(page.getByText(/^\d+ shown$/)).toHaveCount(0);

  await hydro.click();
  await expect(hydro).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/element=Hydro/);
  await expect(page.getByText(/^\d+ shown$/)).toBeVisible();
  for (const icon of await page.locator(".card .card-element").all())
    await expect(icon).toHaveAttribute("title", "Hydro");

  // A reload keeps it, without opening a panel that doesn't hold it.
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(hydro).toHaveAttribute("aria-pressed", "true");
  await expect(filters).toHaveAttribute("aria-expanded", "false");

  // Under 1024px the panel has it instead.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(elements).toBeHidden();
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(filters).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".chip-active")).toHaveText("Hydro");
});

for (const [width, columns] of [
  [320, 3],
  [390, 3],
  [1024, 6],
  [1280, 8],
  [1440, 8],
]) {
  test(`the characters page fits ${columns} a row at ${width} px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await gotoCharacters(page);
    const look = await page.evaluate(() => {
      const top = (el: Element) => Math.round(el.getBoundingClientRect().top);
      const cards = [...document.querySelectorAll(".gallery .card")];
      return {
        columns: cards.filter((card) => top(card) === top(cards[0])).length,
        // Search, Filters, Sort, its direction and Edit roster.
        rows: new Set(
          [
            ...document.querySelectorAll(
              ".search-input, .tool-btn, .sort-group, .edit-open",
            ),
          ].map(top),
        ).size,
        cutOff: [...document.querySelectorAll<HTMLElement>(".card-name")]
          .filter((name) => name.scrollWidth > name.clientWidth + 1)
          .map((name) => name.textContent),
        sideways: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(look).toEqual({
      columns,
      rows: width < 1024 ? 2 : 1,
      cutOff: [],
      sideways: 0,
    });
  });
}

test("on a phone Edit roster keeps its name, and the count shown goes below", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await gotoCharacters(page);
  const edit = page.getByRole("button", { name: /^Edit roster \d+ \/ \d+$/ });
  await expect(edit).toBeVisible();
  const filters = page.getByRole("button", { name: /^Filters/ });
  const top = async (of: Locator) => Math.round((await of.boundingBox())!.y);

  await filters.click();
  await page.locator(".sort-group .tool-btn").focus();
  await page.keyboard.press("Tab");
  await expect(edit).toBeFocused();
  await page.locator(".chip", { hasText: "Hydro" }).click();
  const shown = page.getByText(/^\d+ shown$/);
  await expect(shown).toBeVisible();
  const panel = page.locator(".filters-panel");
  await expect
    .poll(async () => {
      const box = (await panel.boundingBox())!;
      return (await shown.boundingBox())!.y >= box.y + box.height;
    })
    .toBe(true);
  expect(await top(edit)).toBe(await top(filters));
});

test("selected filters stay readable in the goal picker", async ({ page }) => {
  await installApiMocks(page);
  await page.goto("/tools/planner", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: /add/i }).first().click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("button", { name: /^Filters/ }).click();
  await expectReadableChips(page, 16);
  await picker.getByText("Weapon", { exact: true }).click();
  await picker.getByRole("button", { name: /^Filters/ }).click();
  await expectReadableChips(page, 8);
});
test.describe("Builds talent targets", () => {
  test.use({ hasTouch: true });
  const drop = (pct: number) => ({
    mean_pct_drop: pct,
    median_pct_drop: pct,
    min_pct_drop: pct,
    max_pct_drop: pct,
    tier: "negligible",
  });

  test("low priority announces damage ties and conditions without level goals", async ({
    page,
  }) => {
    await mockFurina(page, "Kazuha");
    await page.route("**/api/character-summary/**", (route) =>
      route.fulfill({
        json: {
          key: "KaedeharaKazuha",
          upToDate: true,
          weapons: [],
          sets: [],
          main_stats: { sands: [], goblet: [], circlet: [] },
          talent_importance: {
            teams: 2,
            auto: drop(1),
            skill: drop(0),
            burst: drop(0.5),
          },
          talent_damage_order: {
            order: ["burst", "auto", "skill"],
            conditional: ["burst"],
            tied: ["auto", "skill"],
          },
        },
      }),
    );
    await page.goto("/characters?c=Kazuha");
    const card = page.locator('[data-kind="talent"]');
    await expect(card).toContainText("Low priority");
    await expect(card).not.toContainText("Lv");
    // Chromium alone infers this role even when Safari drops it.
    await expect(card.getByRole("list")).toHaveAttribute("role", "list");
    await expect(card.getByRole("list")).toMatchAriaSnapshot(`
      - list:
        - listitem: Rank 1 Burst if you use it
        - listitem: Tied for rank 2 Normal
        - listitem: Tied for rank 2 Skill
    `);
  });

  test("shows guide order and keeps damage on the level for focus and tap", async ({
    page,
  }) => {
    await mockFurina(page);
    await page.route("**/api/character-summary/**", (route) =>
      route.fulfill({
        json: {
          key: "Furina",
          upToDate: true,
          weapons: [],
          sets: [],
          main_stats: { sands: [], goblet: [], circlet: [] },
          guide_priority: {
            talent_priority: ["burst", "skill"],
            talent_min: { burst: 8, skill: 6 },
          },
          talent_importance: {
            teams: 2,
            auto: drop(0),
            skill: drop(1),
            burst: drop(0.5),
          },
        },
      }),
    );
    await page.goto("/characters?c=Furina");
    const card = page
      .getByRole("tabpanel", { name: "Builds" })
      .getByRole("list")
      .filter({ has: page.getByRole("button", { name: "Burst Lv 8" }) });
    await expect(card.getByRole("listitem")).toHaveText([
      /Burst\s*Lv 8/,
      /Skill\s*Lv 6/,
      /Normal\s*Lv 1/,
    ]);
    await expect(card).not.toContainText("Negligible");
    const level = card.getByRole("button", { name: "Burst Lv 8" });
    await level.focus();
    await expect(level).toHaveAccessibleDescription(/\+0\.5% DPS/);
    await page.keyboard.press("Escape");
    await expect(level).toHaveAccessibleDescription("");
    await expect(level).toBeFocused();
    await expect(page).toHaveURL(/c=Furina/);
    await page.keyboard.press("Escape");
    await expect.poll(() => openCharacter(page)).toBeNull();

    await page.goto("/characters?c=Furina");
    await level.tap();
    await expect(page.getByRole("dialog", { name: "Burst" })).toContainText(
      "+0.5% DPS",
    );
  });
});
