import { expect, test, type Page } from "@playwright/test";
import { installApiMocks, PRODUCTION_BUILD } from "./helpers";

test.skip(PRODUCTION_BUILD, "dev only");

test("Battle Chronicle file review keeps the allowed records in the page", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/settings#import");
  await expect(
    page.getByRole("button", { name: "Preview Battle Chronicle" }),
  ).toBeEnabled({ timeout: 25_000 });
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST") sent.push(request.url());
  });

  const marker = "synthetic-session-cookie";
  const input = page.getByLabel("Battle Chronicle refresh file");
  await input.setInputFiles({
    name: "battle-chronicle.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        cookie: marker,
        server: "os_usa",
        refreshedAt: "2026-12-15T00:00:00.000Z",
        ownedCharacterIds: [12],
        abyss: { mode: "abyss", seasons: [] },
        theater: { mode: "theater", seasons: [] },
        stygian: {
          mode: "stygian",
          seasons: [
            {
              scheduleId: "201",
              closes: "2026-12-15T08:59:59.000Z",
              difficulty: 5,
              token: marker,
              bosses: [
                { monsterId: 1, enemy: "Boss", team: [12], avatarName: marker },
              ],
            },
          ],
        },
      }),
    ),
  });

  const review = page.getByRole("region", {
    name: "Battle Chronicle data preview",
  });
  await expect(review).toContainText('"server": "os_usa"');
  await expect(review).toContainText('"scheduleId": "201"');
  await expect(review).toContainText('"difficulty": 5');
  await expect(review).not.toContainText(marker);
  await review.getByRole("button", { name: "Clear preview" }).click();
  await expect(review).toHaveCount(0);
  expect(sent).toEqual([]);
});

async function signIn(page: Page) {
  await installApiMocks(page);
  await page.route("**/api/auth/get-session*", (route) =>
    route.fulfill({
      json: {
        user: { id: "u1", name: "Test User", email: "test@example.com" },
        session: { id: "s-u1", userId: "u1" },
      },
    }),
  );
}

test("a signed-in import sends only the reviewed records", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page);
  const posts: unknown[] = [];
  let status = 500;
  await page.route("**/api/battle-records", (route) => {
    posts.push(route.request().postDataJSON());
    return route.fulfill({ status, json: { saved: 1 } });
  });
  await page.goto("/settings#import");
  await expect(
    page.getByRole("button", { name: "Preview Battle Chronicle" }),
  ).toBeEnabled({ timeout: 25_000 });

  const refresh = {
    server: "os_usa",
    refreshedAt: "2026-12-15T00:00:00.000Z",
    ownedCharacterIds: [12],
    abyss: { mode: "abyss", seasons: [] },
    theater: { mode: "theater", seasons: [] },
    stygian: {
      mode: "stygian",
      seasons: [
        {
          scheduleId: "201",
          closes: "2026-12-15T08:59:59.000Z",
          difficulty: 5,
          bosses: [{ monsterId: 1, enemy: "Boss", team: [12] }],
        },
      ],
    },
  };
  await page.getByLabel("Battle Chronicle refresh file").setInputFiles({
    name: "battle-chronicle.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...refresh, cookie: "synthetic" })),
  });
  const send = page.getByRole("button", { name: "Import battles" });
  await expect(send).toBeVisible();
  expect(posts).toEqual([]);

  // A failed import keeps the file, so it can be sent again.
  await send.click();
  await expect(page.getByText("Couldn’t import. Try again.")).toBeVisible();
  status = 200;
  await send.click();
  await expect(page.getByText("Battles imported.")).toBeVisible();
  await expect(send).toHaveCount(0);
  expect(posts).toEqual([
    { account: "u1", refresh },
    { account: "u1", refresh },
  ]);
});
