import { test, expect, type Page } from "@playwright/test";
import { e2eCharacters } from "../src/lib/e2e/fixtures";
import { paimonFile } from "../src/lib/testing/paimon-file";
import { installApiMocks } from "./helpers";
import { PullServer, pullsFor, wishFile } from "./pull-data";

const AMERICA = "600000001";
const ASIA = "800000001";
const EXCEL =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const HOMA = "13501";
const AMOS = "15502";
const item = (nameId: string) =>
  String(e2eCharacters().find((c) => c.name_id === nameId)!.game_id);

const characterPulls = pullsFor(
  "301",
  [
    { itemId: item("Nahida"), pity: 40, day: "2026-03-01" },
    { itemId: item("Furina"), pity: 77, day: "2026-05-01" },
  ],
  43,
);
const weaponPulls = pullsFor(
  "302",
  [
    { itemId: HOMA, pity: 62, day: "2026-04-01" },
    { itemId: AMOS, pity: 66, day: "2026-06-01" },
  ],
  12,
);
const america = { uid: AMERICA, pulls: [...characterPulls, ...weaponPulls] };
const asia = {
  uid: ASIA,
  pulls: pullsFor(
    "301",
    [{ itemId: item("Yelan"), pity: 5, day: "2026-02-01" }],
    7,
  ),
};

async function open(page: Page, server: PullServer) {
  await installApiMocks(page);
  await server.attach(page);
  await page.goto("/tools/pulls?view=history");
}

const lane = (page: Page, name: string) => page.getByRole("region", { name });
const dialog = (page: Page) => page.getByRole("dialog");

async function choose(page: Page, file: ReturnType<typeof wishFile>) {
  await dialog(page).locator("input[type=file]").setInputFiles(file);
}

async function noSideScroll(page: Page) {
  const extra = await page.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  );
  expect(extra).toBeLessThanOrEqual(0);
}

for (const width of [1280, 390, 320]) {
  test(`a first import shows pity and past 5-stars at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, new PullServer());
    await expect(
      page.getByText("See how close your next 5★ is."),
    ).toBeVisible();
    // The app isn't out yet.
    await expect(page.getByText("desktop app")).toHaveCount(0);

    await page.getByRole("button", { name: "Import a file" }).click();
    await expect(dialog(page)).toContainText(
      "Importing saves your UID and pulls to your account.",
    );
    await noSideScroll(page);
    await choose(page, wishFile([america]));

    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole("status")).toHaveText("300 pulls added.");
    const character = lane(page, "Character");
    await expect(character).toContainText("43");
    await expect(character).toContainText("of 90 pulls");
    await expect(character.getByRole("listitem").nth(1)).toContainText("77");
    await expect(character.getByRole("listitem").nth(2)).toContainText("40+");
    await expect(lane(page, "Weapon")).toContainText("Guarantee unknown");
    await expect(lane(page, "Weapon")).toContainText("Off-banner");
    await expect(lane(page, "Weapon")).toContainText("of 80 pulls");
    await noSideScroll(page);
  });
}

test("importing the same file again adds nothing", async ({ page }) => {
  const server = new PullServer();
  await open(page, server);
  await page.getByRole("button", { name: "Import a file" }).click();
  await choose(page, wishFile([america]));
  await expect(page.getByRole("status")).toHaveText("300 pulls added.");
  const before = server.saved.get("u1")?.[0].pulls;

  await page.getByRole("button", { name: "Import", exact: true }).click();
  await choose(page, wishFile([america]));
  await expect(page.getByRole("status")).toHaveText("No new pulls.");
  expect(server.saved.get("u1")?.[0].pulls).toEqual(before);
});

test("two game accounts stay apart", async ({ page }) => {
  await open(page, new PullServer());
  await page.getByRole("button", { name: "Import a file" }).click();
  await choose(page, wishFile([america, asia]));
  await expect(lane(page, "Character")).toContainText("43");

  await page.getByRole("button", { name: "Game account" }).click();
  await page.getByRole("option", { name: "Asia" }).click();
  await expect(lane(page, "Character")).toContainText("7");
  await expect(lane(page, "Character")).not.toContainText("43");
  await expect(lane(page, "Weapon")).toHaveCount(0);
});

test("a failed save keeps the dialog open, and trying again finishes it", async ({
  page,
}) => {
  const server = new PullServer();
  server.save("u1", asia);
  await open(page, server);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  server.failSave = 503;
  await choose(page, wishFile([america]));
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "Could not save your pulls. Try again.",
  );
  expect(server.saved.get("u1")?.map((h) => h.uid)).toEqual([ASIA]);

  server.failSave = 0;
  await choose(page, wishFile([america]));
  await expect(dialog(page)).toHaveCount(0);
  await expect(lane(page, "Character")).toContainText("43");
  expect(server.saved.get("u1")).toHaveLength(2);
});

test("a sign-in from another tab gets nobody else's pulls", async ({
  page,
}) => {
  const server = new PullServer();
  server.save("u1", asia);
  await open(page, server);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  server.user = "u2";
  await choose(page, wishFile([america]));
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "Your sign-in changed. Reload the page.",
  );
  expect(server.saved.has("u2")).toBe(false);
  expect(server.saved.get("u1")?.map((h) => h.uid)).toEqual([ASIA]);

  await page.reload();
  await expect(page.getByText("See how close your next 5★ is.")).toBeVisible();
});

test("once the page sees another sign-in, the first one's pulls are gone", async ({
  page,
}) => {
  const server = new PullServer();
  server.save("u1", america);
  await open(page, server);
  await expect(lane(page, "Character")).toBeVisible();

  // What the sign-in library sends to every other tab.
  server.user = "u2";
  server.failLoad = 500;
  await page.evaluate(() =>
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: "better-auth.message",
        newValue: JSON.stringify({ event: "session", data: { trigger: "x" } }),
      }),
    ),
  );
  await expect(page.getByText("Could not load your pulls.")).toBeVisible();
  await expect(lane(page, "Character")).toHaveCount(0);

  server.failLoad = 0;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("See how close your next 5★ is.")).toBeVisible();
});

test("a file that can't be used is refused before anything is sent", async ({
  page,
}) => {
  const server = new PullServer();
  await open(page, server);
  await page.getByRole("button", { name: "Import a file" }).click();
  const alert = dialog(page).getByRole("alert");
  await choose(page, {
    name: "notes.json",
    mimeType: "application/json",
    buffer: Buffer.from("not json"),
  });
  await expect(alert).toHaveText("This isn't a UIGF file.");

  await choose(page, {
    name: "notes.xlsx",
    mimeType: EXCEL,
    buffer: Buffer.from("PK\x03\x04 not a workbook"),
  });
  await expect(alert).toBeVisible();
  await expect(alert).not.toHaveText("This isn't a UIGF file.");

  // Another account's pull under a known ID.
  server.save("u1", america);
  const before = structuredClone(server.saved);
  const [first, ...rest] = america.pulls;
  const changed = [{ ...first, itemId: "11302" }, ...rest];
  await choose(page, wishFile([{ uid: AMERICA, pulls: changed }]));
  await expect(alert).toHaveText(
    "These pulls don't match the ones already saved.",
  );
  expect(server.saved).toEqual(before);
  expect(server.posts).toBe(1);
});

test("a dropped file is imported", async ({ page }) => {
  await open(page, new PullServer());
  await page.getByRole("button", { name: "Import a file" }).click();
  const text = wishFile([america]).buffer.toString();
  await page.evaluate((json) => {
    const data = new DataTransfer();
    data.items.add(new File([json], "wishes.json"));
    const options = { dataTransfer: data, bubbles: true, cancelable: true };
    document
      .querySelector("[role=dialog]")
      ?.dispatchEvent(new DragEvent("drop", options));
  }, text);
  await expect(page.getByRole("status")).toHaveText("300 pulls added.");
});

test("a long history folds to one row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const server = new PullServer();
  const fives = Array.from({ length: 24 }, (_, i) => ({
    itemId: item(i % 2 ? "Furina" : "Nahida"),
    pity: 3,
    day: `2025-${String(1 + (i >> 1)).padStart(2, "0")}-0${1 + (i % 2)}`,
  }));
  server.save("u1", { uid: ASIA, pulls: pullsFor("301", fives, 2) });
  await open(page, server);
  const items = lane(page, "Character").getByRole("listitem");
  await expect(items).toHaveCount(5);
  await page.getByRole("button", { name: "Show all 24" }).click();
  await expect(items).toHaveCount(25);
  await noSideScroll(page);
  await page.getByRole("button", { name: "Show less" }).click();
  await expect(items).toHaveCount(5);
});

for (const width of [390, 1280, 1920]) {
  test(`plates are one size and link nowhere at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const server = new PullServer();
    server.save("u1", america);
    server.save("u1", {
      uid: AMERICA,
      pulls: pullsFor("200", [{ itemId: AMOS, pity: 9, day: "2026-02-01" }], 4),
    });
    await open(page, server);
    const plates = page.locator("ol > li > :first-child");
    await expect(plates).toHaveCount(3 + 3 + 2);
    await expect(async () => {
      const widths = await plates.evaluateAll((all) =>
        all.map((plate) => plate.getBoundingClientRect().width),
      );
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1.5);
    }).toPass();
    await expect(page.locator("ol a")).toHaveCount(0);
  });
}

test("signed out, failed and refreshed states", async ({ page }) => {
  const server = new PullServer();
  server.failLoad = 500;
  await open(page, server);
  await expect(page.getByText("Could not load your pulls.")).toBeVisible();
  server.failLoad = 0;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("button", { name: "Import a file" }),
  ).toBeVisible();

  server.user = null;
  await page.reload();
  await expect(page.getByText("Sign in to see your pulls.")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in" }).last(),
  ).toHaveAttribute("href", "/settings#account");
});

test("an account with only beginner pulls says so", async ({ page }) => {
  const server = new PullServer();
  server.save("u1", { uid: AMERICA, pulls: pullsFor("100", [], 8) });
  await open(page, server);
  await expect(page.getByText("No 5★ yet.")).toBeVisible();
});

test("switching views keeps the address", async ({ page }) => {
  await installApiMocks(page);
  await new PullServer().attach(page);
  await page.goto("/tools/pulls");
  const views = page.getByRole("group", { name: "Show" });
  // The first click may come before the page is ready for it.
  await expect(async () => {
    await views.getByRole("button", { name: "History" }).click();
    await expect(page).toHaveURL(/view=history/, { timeout: 1_000 });
  }).toPass();
  await expect(
    page.getByRole("heading", { name: "Pull history" }),
  ).toBeVisible();
  await views.getByRole("button", { name: "Suggestions" }).click();
  await expect(page).not.toHaveURL(/view=/);
  await expect(
    page.getByRole("heading", { name: "Pull Suggestions" }),
  ).toBeVisible();
});

/** A paimon.moe export: a 5-star after 30 pulls, then 12 more. */
function paimon() {
  const rows = Array.from({ length: 42 }, (_, i) => ({
    name: i === 29 ? "Nahida" : "Debate Club",
    time: `2026-03-01 10:${String(i).padStart(2, "0")}:00`,
    rank: i === 29 ? 5 : 3,
  }));
  return {
    name: "paimonmoe_wish_history.xlsx",
    mimeType: EXCEL,
    buffer: Buffer.from(paimonFile({ "Character Event": rows })),
  };
}

test("a paimon.moe file asks for a UID, and only takes a real one", async ({
  page,
}) => {
  const server = new PullServer();
  await open(page, server);
  await page.getByRole("button", { name: "Import a file" }).click();
  await choose(page, paimon());
  await expect(dialog(page)).toContainText("42 pulls");
  const field = page.getByLabel("Genshin UID");
  const go = dialog(page).getByRole("button", { name: "Import", exact: true });
  await expect(go).toBeDisabled();
  for (const [uid, problem] of [
    ["60000000a", "Use digits only."],
    ["060000001", "A UID can't start with 0."],
    ["60000001", "A UID has 9 or 10 digits."],
    ["60000000111", "A UID has 9 or 10 digits."],
    ["1000000001", "No server uses this UID."],
  ]) {
    await field.fill(uid);
    await field.blur();
    await expect(dialog(page)).toContainText(problem);
    await expect(go).toBeDisabled();
    await field.press("Enter");
  }
  expect(server.posts).toBe(0);

  await field.fill(`  ${AMERICA} `);
  await expect(dialog(page)).toContainText("Server: America");
  await go.click();
  await expect(page.getByRole("status")).toHaveText("42 pulls added.");
  await expect(lane(page, "Character")).toContainText("12");
  expect(server.saved.get("u1")?.map((h) => h.uid)).toEqual([AMERICA]);
});

test("a paimon.moe file goes to the account picked", async ({ page }) => {
  const server = new PullServer();
  server.save("u1", america);
  server.save("u1", asia);
  const before = structuredClone(server.saved.get("u1")![0]);
  const accounts = page.getByRole("button", { name: "Game account" });
  await open(page, server);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await choose(page, paimon());
  const go = dialog(page).getByRole("button", { name: "Import", exact: true });
  await expect(page.getByLabel("Genshin UID")).toHaveCount(0);

  // Another player's file.
  server.failSave = 409;
  await go.click();
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "These pulls don't match this account.",
  );
  await expect(go).toHaveCount(0);

  server.failSave = 0;
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);

  // It starts with the account on screen.
  await accounts.click();
  await page.getByRole("option", { name: "Asia" }).click();
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await choose(page, paimon());
  await expect(page.getByRole("radio", { name: "Asia" })).toBeChecked();
  await go.click();
  await expect(page.getByRole("status")).toHaveText("42 pulls added.");
  expect(server.saved.get("u1")![0]).toEqual(before);
  expect(server.saved.get("u1")![1].pulls).toHaveLength(12 + 42);

  // The notice was about Asia.
  await accounts.click();
  await page.getByRole("option", { name: "America" }).click();
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("removing pulls asks first, and takes one game account", async ({
  page,
}) => {
  const server = new PullServer();
  server.save("u1", america);
  server.save("u1", asia);
  await open(page, server);
  const start = page.getByRole("button", { name: "Remove these pulls" });
  await start.click();
  await expect(dialog(page)).toContainText(`America ${AMERICA}`);
  await expect(dialog(page)).toContainText("300 pulls.");
  await dialog(page).getByRole("button", { name: "Keep" }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(server.saved.get("u1")).toHaveLength(2);

  await start.click();
  const remove = dialog(page).getByRole("button", { name: "Remove" });
  server.failRemove = 500;
  await remove.click();
  await expect(dialog(page).getByRole("alert")).toHaveText(
    "Could not remove your pulls. Try again.",
  );
  expect(server.saved.get("u1")).toHaveLength(2);

  server.failRemove = 0;
  await remove.click();
  await expect(page.getByRole("status")).toHaveText("America pulls removed.");
  await expect(lane(page, "Character")).toContainText("7");
  expect(server.saved.get("u1")?.map((h) => h.uid)).toEqual([ASIA]);
});
