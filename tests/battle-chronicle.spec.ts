import { expect, test } from "@playwright/test";
import { PRODUCTION_BUILD } from "./helpers";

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
        abyss: { mode: "abyss", seasons: [] },
        theater: { mode: "theater", seasons: [] },
        stygian: {
          mode: "stygian",
          seasons: [
            {
              scheduleId: "201",
              difficulty: 5,
              token: marker,
              bosses: [{ monsterId: 1, team: [12], avatarName: marker }],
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
