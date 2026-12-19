import { test, expect, type Page } from "@playwright/test";
import { installApiMocks } from "./helpers";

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
