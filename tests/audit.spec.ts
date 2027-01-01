import { test, expect, type Page } from "@playwright/test";
import { installApiMocks, PRODUCTION_BUILD } from "./helpers";

// Build Audit grades only what the roster has data for.

const summary = (key: string) => ({
  key,
  upToDate: true,
  weapons: [],
  sets: [{ key: "NoblesseOblige", count: 4, teams: 10 }],
  main_stats: { sands: [], goblet: [], circlet: [] },
});

async function openAudit(page: Page, levels: Record<string, number>) {
  await installApiMocks(page);
  await page.route("**/api/character-index", (route) =>
    route.fulfill({
      json: {
        characters: Object.fromEntries(
          ["Furina", "Bennett", "Yelan"].map((key) => [key, summary(key)]),
        ),
      },
    }),
  );
  await page.addInitScript((levels) => {
    const owned = ["Furina", "Bennett", "Yelan"];
    localStorage.setItem(
      "charactersOwned",
      JSON.stringify(
        [
          ...owned,
          "Hutao",
          "Zhongli",
          "Albedo",
          "RaidenShogun",
          "Kazuha",
          "Xiangling",
          // Left out, these would count as owned.
          "Neuvillette",
          "Xingqiu",
          "Nahida",
          "Vesna",
        ].map((name_id) => ({
          name_id,
          isOwned: owned.includes(name_id),
          progress: levels[name_id]
            ? {
                level: levels[name_id],
                ascension: 4,
                constellation: 0,
                talents: { normal: 1, skill: 1, burst: 1 },
                weapon: null,
              }
            : null,
        })),
      ),
    );
  }, levels);
  await page.goto("/tools/audit", { waitUntil: "domcontentloaded" });
}

test("asks for levels when the roster has none", async ({ page }) => {
  await openAudit(page, {});
  await expect(
    page.getByText("Add your levels to audit your builds."),
  ).toBeVisible();
  await expect(
    page.getByRole("main").getByRole("link", { name: "Import account" }),
  ).toHaveAttribute("href", "/settings#import");
});

test("leaves out characters without levels, and artifacts nobody has", async ({
  page,
}) => {
  await openAudit(page, { Furina: 60 });
  const queue = page.getByRole("region", { name: "Build next" });
  await expect(queue.getByRole("button", { name: /Furina/ })).toBeVisible();
  await expect(queue.getByRole("button", { name: /Bennett/ })).toHaveCount(0);
  await expect(queue).toContainText("2 without levels.");
  await expect(
    page.getByRole("heading", { name: "Levels & talents" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Artifacts" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Artifacts/ })).toHaveCount(0);
});

test("says why a character with levels isn't graded", async ({ page }) => {
  await openAudit(page, { Furina: 60 });
  await page.route("**/api/character-index", (route) =>
    route.fulfill({ json: { characters: { Bennett: summary("Bennett") } } }),
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  const queue = page.getByRole("region", { name: "Build next" });
  await expect(queue.getByText(/Couldn’t grade/)).toHaveCount(1);
  await expect(queue).toContainText("1 without levels.");
});

const LEVELS = { Furina: 60, Bennett: 60, Yelan: 60 };
const ignoredTile = (page: Page) =>
  page
    .getByRole("group", { name: "Show" })
    .getByRole("button", { name: /^Ignored/ });

test("ignores a character, finds them again and stops ignoring them", async ({
  page,
}) => {
  await openAudit(page, LEVELS);
  const queue = page.getByRole("region", { name: "Build next" });
  await expect(page.getByText("3 characters checked")).toBeVisible();
  await expect(ignoredTile(page)).toHaveCount(0);

  await queue.getByRole("button", { name: /Bennett/ }).click();
  await page.getByRole("button", { name: "Ignore Bennett" }).click();

  // Gone from the list and the counts; the panel stays for the undo.
  await expect(queue.getByRole("button", { name: /Bennett/ })).toHaveCount(0);
  await expect(page.getByText("2 characters checked")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add 2 to Goals" }),
  ).toBeVisible();
  const undo = page.getByRole("button", { name: "Stop ignoring Bennett" });
  await expect(undo).toBeFocused();

  await page.reload({ waitUntil: "domcontentloaded" });
  await ignoredTile(page).click();
  const ignored = page.getByRole("region", { name: "Ignored" });
  await expect(ignored.getByRole("button")).toHaveCount(1);
  await undo.click();
  await expect(page.getByText("3 characters checked")).toBeVisible();
  await expect(ignoredTile(page)).toHaveCount(0);
  await expect(page).not.toHaveURL(/show=/);
  await expect(
    page.getByRole("button", { name: "Ignore Bennett" }),
  ).toBeFocused();
});

test("says so when everyone is ignored", async ({ page }) => {
  await openAudit(page, LEVELS);
  for (let left = 3; left > 0; left--) {
    await page
      .getByRole("region", { name: "Build next" })
      .getByRole("listitem")
      .first()
      .getByRole("button")
      .click();
    await page.getByRole("button", { name: /^Ignore / }).click();
  }
  await expect(page.getByText("No one left to check.")).toBeVisible();
  await expect(page.getByText("Everyone meets")).toHaveCount(0);
  await expect(ignoredTile(page)).toContainText("3");
});

test("on a phone, ignoring keeps the sheet open and links to the list", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAudit(page, LEVELS);
  await page
    .getByRole("region", { name: "Build next" })
    .getByRole("button", { name: /Bennett/ })
    .click();
  const sheet = page.getByRole("dialog", { name: "Bennett" });
  await sheet.getByRole("button", { name: "Ignore Bennett" }).click();
  await expect(
    sheet.getByRole("button", { name: "Stop ignoring Bennett" }),
  ).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);

  await page.getByRole("button", { name: "1 ignored" }).click();
  await expect(ignoredTile(page)).toBeInViewport({ ratio: 1 });
  await page
    .getByRole("region", { name: "Ignored" })
    .getByRole("button", { name: /Bennett/ })
    .click();
  await sheet.getByRole("button", { name: "Stop ignoring Bennett" }).click();
  await expect(
    sheet.getByRole("button", { name: "Ignore Bennett" }),
  ).toBeVisible();
});

/** A signed-in player whose saves can be made to fail. */
async function signIn(page: Page) {
  const account = {
    signedIn: true,
    failSaves: false,
    ignored: ["Yelan"] as string[] | null,
    rev: 1,
  };
  await page.route("**/api/auth/get-session*", (r) =>
    r.fulfill({
      json: account.signedIn
        ? {
            user: { id: "u1", name: "Test", email: "test@example.com" },
            session: { userId: "u1", id: "s1" },
          }
        : null,
    }),
  );
  await page.route("**/api/auth/sign-out", (r) => {
    account.signedIn = false;
    return r.fulfill({ json: { success: true } });
  });
  for (const [path, field] of [
    ["calculator-goals", "goals"],
    ["roster", "roster"],
  ]) {
    await page.route(`**/api/${path}`, (r) =>
      r.fulfill({
        json:
          r.request().method() === "POST"
            ? { ok: true, rev: "r1" }
            : { account: "u1", [field]: null, rev: null },
      }),
    );
  }
  await page.route("**/api/audit-ignored", (r) => {
    if (r.request().method() === "GET") {
      return r.fulfill({
        json: {
          account: "u1",
          ignored: account.ignored,
          rev: `r${account.rev}`,
        },
      });
    }
    if (account.failSaves) return r.fulfill({ status: 500, body: "no" });
    const body = r.request().postDataJSON();
    if (body.baseRev !== `r${account.rev}`) {
      return r.fulfill({
        status: 409,
        json: { ignored: account.ignored, rev: `r${account.rev}` },
      });
    }
    account.ignored = body.ignored;
    account.rev += 1;
    return r.fulfill({ json: { ok: true, rev: `r${account.rev}` } });
  });
  return account;
}

const storedLists = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage).filter((key) =>
      /^lk:audit-ignored:(?!guest)/.test(key),
    ),
  );

test("follows the account, and says when a save fails", async ({ page }) => {
  await openAudit(page, LEVELS);
  // Ignored while signed out: joins the account's list at sign-in.
  await page
    .getByRole("region", { name: "Build next" })
    .getByRole("button", { name: /Furina/ })
    .click();
  await page.getByRole("button", { name: "Ignore Furina" }).click();
  const account = await signIn(page);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(ignoredTile(page)).toContainText("2");
  await expect.poll(() => account.ignored).toEqual(["Furina", "Yelan"]);

  account.failSaves = true;
  await page.getByRole("button", { name: "Ignore Bennett" }).click();
  const problem = page.getByRole("alert").filter({ hasText: "Couldn’t save" });
  await expect(problem).toBeVisible();
  await expect(ignoredTile(page)).toContainText("3");

  // Signing out now would lose it, so it asks.
  const signOut = async () => {
    await page.getByRole("button", { name: "Profile and settings" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
  };
  page.once("dialog", (dialog) => void dialog.dismiss());
  await signOut();
  await expect(problem).toBeVisible();
  expect(account.signedIn).toBe(true);

  account.failSaves = false;
  await problem.getByRole("button", { name: "Try again" }).click();
  await expect(problem).toHaveCount(0);
  await expect
    .poll(() => account.ignored)
    .toEqual(["Bennett", "Furina", "Yelan"]);

  await signOut();
  await expect(ignoredTile(page)).toHaveCount(0);
  // The roster joined the account too, so none is left here.
  await expect(page.getByText("Set up your roster")).toBeVisible();
  expect(await storedLists(page)).toEqual([]);
});

for (const element of ["Anemo", "Geo", "Pyro"]) {
  test(`shows the ${element} Traveler's own talent icons`, async ({ page }) => {
    await installApiMocks(page);
    // The sample characters have no Traveler, so one of them becomes it.
    await page.route("**/tools/audit", async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replaceAll(
        'name_id:"Albedo",name:"Albedo"',
        'name_id:"PlayerBoy",name:"Traveler"',
      );
      await route.fulfill({ response, body });
    });
    await page.route("**/api/character-index", (route) =>
      route.fulfill({
        json: { characters: { TravelerPyro: summary("TravelerPyro") } },
      }),
    );
    await page.route("**/api/character-kit/*", (route) => {
      const id = route.request().url().split("/").pop();
      const skills = ["normal", "skill", "burst"].map((type) => ({
        type,
        icon: `${id}_${type}`,
      }));
      return route.fulfill({ json: { skills, constellations: [] } });
    });
    await page.addInitScript((element) => {
      const bag = "lk:inventory:guest:test";
      const weapon = { key: "FavoniusSword", level: 90, ascension: 6 };
      localStorage.setItem(
        bag,
        JSON.stringify({
          weapons: [{ ...weapon, refinement: 1, location: "TravelerPyro" }],
        }),
      );
      const progress = {
        level: 60,
        ascension: 4,
        constellation: 0,
        talents: { normal: 1, skill: 2, burst: 3 },
        weapon: null,
        element,
      };
      localStorage.setItem(
        "lk:roster:guest",
        JSON.stringify({
          data: [{ name_id: "PlayerBoy", isOwned: true, progress }],
          bag,
        }),
      );
    }, element);
    await page.goto("/tools/audit", { waitUntil: "domcontentloaded" });

    await page
      .getByRole("region", { name: "Build next" })
      .getByRole("button", { name: /Traveler/ })
      .click();
    const talents = page
      .getByRole("article")
      .getByRole("listitem")
      .locator('img[src*="PlayerBoy"]');
    await expect(talents).toHaveCount(3);
    for (const [i, type] of ["normal", "skill", "burst"].entries()) {
      await expect(talents.nth(i)).toHaveAttribute(
        "src",
        new RegExp(`PlayerBoy-${element}_${type}`),
      );
    }
  });
}

/** Vesna alone, wearing four of one set with the main stats the guide wants. */
async function openVesna(page: Page, setKey: string, list: RegExp) {
  await installApiMocks(page);
  const account = await signIn(page);
  account.ignored = [];
  // No guest roster, so sign-in has nothing to ask about.
  await page.addInitScript(() => localStorage.removeItem("charactersOwned"));
  await page.route("**/api/character-index", (route) =>
    route.fulfill({
      json: { characters: { Vesna: { ...summary("Vesna"), sets: [] } } },
    }),
  );
  await page.route("**/api/roster", (route) =>
    route.fulfill({
      json: {
        account: "u1",
        rev: "r1",
        roster: [
          {
            name_id: "Vesna",
            isOwned: true,
            progress: {
              level: 90,
              ascension: 6,
              constellation: 0,
              talents: { normal: 1, skill: 9, burst: 9 },
              weapon: null,
            },
          },
        ],
      },
    }),
  );
  await page.route("**/api/roster/artifacts", (route) =>
    route.fulfill({
      json: {
        artifacts: [
          ["flower", "hp"],
          ["plume", "atk"],
          ["sands", "atk_"],
          ["goblet", "atk_"],
          ["circlet", "critRate_"],
        ].map(([slotKey, mainStatKey]) => ({
          slotKey,
          mainStatKey,
          setKey,
          rarity: 5,
          level: 20,
          location: "Vesna",
          substats: [],
          lock: false,
        })),
      },
    }),
  );
  await page.goto("/tools/audit", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("group", { name: "Show" })
    .getByRole("button", { name: list })
    .click();
  await page
    .getByRole("main")
    .getByRole("button", { name: /Vesna/ })
    .first()
    .click();
  return page.getByRole("listitem").filter({ hasText: "Artifact set" });
}

test("a less recommended set is usable, and lists only better ones", async ({
  page,
}) => {
  test.skip(PRODUCTION_BUILD, "artifact checks are dev only");
  const set = await openVesna(page, "GildedDreams", /^On track 1/);
  await expect(set).toContainText("Usable");
  await expect(set).not.toContainText("Not approved");
  await set.getByRole("button", { name: "Better sets" }).click();
  await expect(page.getByText("Viridescent Venerer")).toBeVisible();
  await expect(page.getByText("A Day Carved From Rising Winds")).toHaveCount(0);
  await expect(page.getByText("Also usable")).toHaveCount(0);
});

test("a wrong set lists the approved ones, then the usable ones", async ({
  page,
}) => {
  test.skip(PRODUCTION_BUILD, "artifact checks are dev only");
  const set = await openVesna(page, "OceanHuedClam", /^Artifacts 1/);
  await expect(set).toContainText("Not approved");
  await set.getByRole("button", { name: "Approved sets" }).click();
  await expect(page.getByText("Also usable")).toBeVisible();
  await expect(page.getByText("Gilded Dreams")).toBeVisible();
});
