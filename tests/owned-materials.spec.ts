import { test, expect, type Page } from "@playwright/test";
import { installApiMocks } from "./helpers";

/** Material names and amounts are made up. */
const COSTS = {
  characters: [],
  weapons: [],
  materials: Object.fromEntries(
    [
      [202, "Mora"],
      [104301, "Teachings of Test"],
      [104302, "Guide to Test"],
    ].map(([id, name]) => [
      id,
      { id, name, icon: "", rankLevel: 2, sources: [] },
    ]),
  ),
  curves: {
    avatarLevelExp: [],
    weaponLevelExpByRarity: {},
    avatarExpItems: [],
    weaponExpItems: [],
  },
};

const good = (materials?: Record<string, number>, level = 80) => ({
  format: "GOOD",
  version: 2,
  source: "test",
  characters: [
    {
      key: "Bennett",
      level,
      constellation: 6,
      ascension: 6,
      talent: { auto: 1, skill: 8, burst: 10 },
    },
  ],
  weapons: [],
  artifacts: [],
  ...(materials ? { materials } : {}),
});

/** By the calendar, as the page counts: a day can have 23 or 25 hours. */
function daysAgo(days: number): string {
  const at = new Date();
  at.setDate(at.getDate() - days);
  return at.toISOString();
}

type Saved = { materials: Record<string, number>; updatedAt: string };

/** The parts of the server a signed-in import uses. */
async function signIn(page: Page, amounts: Saved | null) {
  const state = {
    amounts,
    roster: null as unknown,
    rev: null as string | null,
    omit: false,
    conflict: false,
    posts: [] as Record<string, unknown>[],
    loads: 0,
    removedAt: null as string | null,
  };
  await page.route("**/api/auth/get-session*", (r) =>
    r.fulfill({
      json: {
        user: { id: "u1", name: "Test", email: "test@example.com" },
        session: { userId: "u1", id: "s1" },
      },
    }),
  );
  await page.route("**/api/calculator-goals", (r) =>
    r.fulfill({ json: { account: "u1", goals: null, rev: null } }),
  );
  await page.route("**/api/roster", (r) => {
    if (r.request().method() === "GET")
      return r.fulfill({
        json: { account: "u1", roster: state.roster, rev: state.rev },
      });
    const body = r.request().postDataJSON();
    state.posts.push(body);
    if (state.conflict || body.baseRev !== state.rev) {
      state.conflict = false;
      return r.fulfill({
        status: 409,
        json: { roster: state.roster, rev: state.rev },
      });
    }
    state.roster = body.roster;
    state.rev = new Date().toISOString();
    if (body.materials && !state.omit)
      state.amounts = { materials: body.materials, updatedAt: state.rev };
    return r.fulfill({
      json: {
        ok: true,
        rev: state.rev,
        ...(state.omit && body.materials ? { materialsOmitted: true } : {}),
      },
    });
  });
  await page.route("**/api/roster/materials", (r) => {
    const method = r.request().method();
    if (method === "GET") state.loads += 1;
    else {
      const { account, ...body } = r.request().postDataJSON();
      expect(account).toBe("u1");
      if (method === "DELETE" && body.updatedAt === state.amounts?.updatedAt) {
        state.removedAt = body.updatedAt;
        state.amounts = null;
      } else if (method === "POST" && body.updatedAt === state.removedAt) {
        state.removedAt = null;
        state.amounts = body;
      }
    }
    return r.fulfill({
      json: {
        account: "u1",
        saved: state.amounts,
        removedAt: state.removedAt,
      },
    });
  });
  return state;
}

async function open(page: Page, costs = true) {
  await page.route("**/api/upgrade-costs*", (r) =>
    costs ? r.fulfill({ json: COSTS }) : r.fulfill({ status: 502, body: "" }),
  );
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Choose file" })).toBeEnabled();
}
const importFile = (page: Page, file: unknown) =>
  page.getByLabel("GOOD file", { exact: true }).setInputFiles({
    name: "good.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
const row = (page: Page) =>
  page.locator(".settings-row", { hasText: "Owned materials" });
/** The import's own message: other sections of the page have alerts too. */
const alert = (page: Page) => page.locator(".import-result[role=alert]");
const imported = (page: Page) =>
  expect(page.getByText(/^Imported \d+ owned character/)).toBeVisible();

test("signed out, an import's materials can be removed and brought back", async ({
  page,
}) => {
  await installApiMocks(page);
  await open(page);
  await expect(row(page)).toHaveCount(0);
  await importFile(page, good({ Mora: 1000, TeachingsOfTest: 7, Apple: 3 }));
  await imported(page);
  await expect(row(page)).toContainText("From today");

  // A file without materials leaves them alone, and so does a reload.
  await importFile(page, good(undefined, 81));
  await imported(page);
  await page.reload();
  await expect(row(page)).toContainText("From today");

  const button = row(page).getByRole("button");
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(row(page)).toContainText(
    "Removed until your next import or sync",
  );
  await expect(button).toHaveText("Undo");
  await expect(button).toBeFocused();
  await button.click();
  await expect(row(page)).toContainText("From today");
  const bags = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith("lk:inventory:guest:"))
      .map((key) => JSON.parse(localStorage.getItem(key)!).materials.materials),
  );
  // The apple isn't a planner material. The other book is one they don't have.
  expect(bags).toEqual([{ "202": 1000, "104301": 7, "104302": 0 }]);

  await button.click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Choose file" })).toBeEnabled();
  await expect(row(page)).toHaveCount(0);
});

test("signed in, materials go with the roster and Undo keeps their date", async ({
  page,
}) => {
  await installApiMocks(page);
  const old = {
    materials: { "202": 5 },
    updatedAt: daysAgo(2),
  };
  const state = await signIn(page, old);
  await open(page);
  await expect(row(page)).toContainText("From 2 days ago");
  // A return visit asks once. The first one here also asks after the first save.
  await expect.poll(() => state.loads).toBe(2);
  state.loads = 0;
  await page.reload();
  await expect(row(page)).toContainText("From 2 days ago");
  await page.waitForLoadState("networkidle");
  expect(state.loads).toBe(1);
  await row(page).getByRole("button", { name: "Remove" }).click();
  await row(page).getByRole("button", { name: "Undo" }).click();
  await expect(row(page)).toContainText("From 2 days ago");
  expect(state.amounts).toEqual(old);

  await importFile(page, good({ Mora: 1000 }));
  await imported(page);
  await expect(row(page)).toContainText("From today");
  expect(state.posts.at(-1)).toMatchObject({ materials: { "202": 1000 } });

  // The same roster still sends new amounts, also after another device saved it.
  await importFile(page, good({ Mora: 2000 }));
  await expect.poll(() => state.amounts?.materials["202"]).toBe(2000);
  state.conflict = true;
  state.rev = new Date().toISOString();
  await importFile(page, good({ Mora: 1000 }));
  await expect.poll(() => state.amounts?.materials["202"]).toBe(1000);
  expect(state.conflict).toBe(false);

  // Without materials in the file, the request must not mention them.
  await importFile(page, good(undefined, 81));
  await expect.poll(() => JSON.stringify(state.roster)).toContain('"level":81');
  expect(state.posts.at(-1)).not.toHaveProperty("materials");
  expect(state.amounts?.materials).toEqual({ "202": 1000 });
});

test("turning an import down turns its materials down too", async ({
  page,
}) => {
  await installApiMocks(page);
  const kept = {
    materials: { "202": 5 },
    updatedAt: daysAgo(1),
  };
  const state = await signIn(page, kept);
  state.roster = [{ name_id: "Furina", isOwned: true, progress: null }];
  state.rev = "2026-01-01T00:00:00.000Z";
  await page.addInitScript(() => {
    localStorage.removeItem("charactersOwned");
  });
  await open(page);
  await expect(row(page)).toContainText("From yesterday");
  // Another device saves first.
  state.roster = [{ name_id: "Yelan", isOwned: true, progress: null }];
  state.rev = "2026-01-02T00:00:00.000Z";
  await importFile(page, good({ Mora: 1000 }));
  await page.getByRole("button", { name: "Use cloud" }).click();
  await expect(page.getByRole("button", { name: "Use cloud" })).toHaveCount(0);
  await page.reload();
  await expect(row(page)).toContainText("From yesterday");
  expect(state.amounts).toEqual(kept);
});

test("says when materials couldn't be read or saved", async ({ page }) => {
  await installApiMocks(page);
  const state = await signIn(page, null);
  state.omit = true;
  await open(page);
  await importFile(page, good({ Mora: 1000 }));
  await expect(alert(page)).toHaveText(
    "Materials weren't saved. Import again.",
  );
  await imported(page);
  await importFile(page, good({ Apple: 3 }));
  await expect(alert(page)).toHaveText(
    "No materials in this file could be read.",
  );
  await imported(page);
  await expect(row(page)).toHaveCount(0);
});

/** An import that asks "which copy?": another device saved first. */
async function importAsks(page: Page) {
  await installApiMocks(page);
  const state = await signIn(page, null);
  state.omit = true;
  state.roster = [{ name_id: "Furina", isOwned: true, progress: null }];
  state.rev = "2026-01-01T00:00:00.000Z";
  await page.addInitScript(() => localStorage.removeItem("charactersOwned"));
  await open(page);
  await expect(page.getByText("Imported")).toHaveCount(0);
  state.roster = [{ name_id: "Yelan", isOwned: true, progress: null }];
  state.rev = "2026-01-02T00:00:00.000Z";
  await importFile(page, good({ Mora: 1000 }));
  await expect(page.getByRole("button", { name: "Use cloud" })).toBeVisible();
  return state;
}
const upload = (page: Page) =>
  page.getByRole("button", { name: "Upload local" }).click();

test("says when an import's materials couldn't be saved after the question", async ({
  page,
}) => {
  const state = await importAsks(page);
  await upload(page);
  await expect(alert(page)).toHaveText(
    "Materials weren't saved. Import again.",
  );
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Importing again works, and the message goes.
  state.omit = false;
  await importFile(page, good({ Mora: 1000 }));
  await expect.poll(() => state.amounts?.materials["202"]).toBe(1000);
  await expect(alert(page)).toHaveCount(0);
});

test("says so on another page too, and leads back to the import", async ({
  page,
}) => {
  await importAsks(page);
  // The question waits, and comes back wherever the player is.
  await page.goto("/patch-notes");
  await upload(page);
  const dialog = page.getByRole("dialog", { name: "Materials weren't saved" });
  await dialog.getByRole("link", { name: "Import again" }).click();
  await expect(alert(page)).toHaveText(
    "Materials weren't saved. Import again.",
  );
  await expect(dialog).toHaveCount(0);
});

test("a missing material list doesn't stop the import", async ({ page }) => {
  await installApiMocks(page);
  await open(page, false);
  await importFile(page, good({ Mora: 1000 }));
  await imported(page);
  await expect(alert(page)).toHaveText(
    "Materials weren't imported. Import again.",
  );
});

test("an import stops when the player signs out while it loads", async ({
  page,
}) => {
  await installApiMocks(page);
  const state = await signIn(page, null);
  await open(page);
  await expect.poll(() => state.rev).not.toBeNull();
  const posts = state.posts.length;
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/upgrade-costs*", async (r) => {
    await held;
    await r.fulfill({ json: COSTS });
  });
  await page.route("**/api/auth/sign-out", (r) =>
    r.fulfill({ json: { success: true } }),
  );
  const asked = page.waitForRequest("**/api/upgrade-costs*");
  await importFile(page, good({ Mora: 1000 }));
  await asked;
  await page.route("**/api/auth/get-session*", (r) =>
    r.fulfill({ json: null }),
  );
  await page.getByRole("button", { name: "Sign out" }).first().click();
  await expect(page.getByText("test@example.com")).toHaveCount(0);
  answer();
  await expect(alert(page)).toHaveText(
    "Account changed during import — import again.",
  );
  await expect(row(page)).toHaveCount(0);
  expect(state.posts).toHaveLength(posts);
});

test("the amounts need a sign-in", async ({ request }) => {
  const url = "/api/roster/materials";
  // Its own per-minute budget, as in desktop-api.spec.ts.
  const headers = { "CF-Connecting-IP": "192.0.2.2" };
  expect((await request.get(url, { headers })).status()).toBe(401);
  expect((await request.post(url, { headers, data: {} })).status()).toBe(401);
  expect((await request.delete(url, { headers, data: {} })).status()).toBe(401);
});
