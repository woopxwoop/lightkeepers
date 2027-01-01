import { test, expect, type Page } from "@playwright/test";
import { DISCORD_INVITE_URL } from "../src/lib/site";
import { installApiMocks } from "./helpers";

test("the desktop app page offers the download and says it's unofficial", async ({
  page,
}) => {
  await installApiMocks(page);
  await page.goto("/app");

  await expect(
    page.getByRole("heading", { name: "Connect your account" }),
  ).toBeVisible();
  const downloads = page.getByRole("link", { name: "Download for Windows" });
  await expect(downloads).toHaveCount(2);
  await expect(downloads.first()).toHaveAttribute("href", "/app/download");

  await expect(page.getByText("Unofficial. It reads")).toBeVisible();
  await page.getByRole("link", { name: "Is it safe to use?" }).click();
  await expect(
    page.getByRole("heading", { name: "Could I get banned?" }),
  ).toBeInViewport();
});

test("it says it's an open beta and where to report problems", async ({
  page,
}) => {
  await installApiMocks(page);
  await page.goto("/app");

  await expect(page.getByText("It's in open beta")).toBeVisible();
  await expect(page.getByRole("link", { name: "on Discord" })).toHaveAttribute(
    "href",
    DISCORD_INVITE_URL,
  );
  for (const name of ["Endgame", "Audit", "codes", "Goals"])
    await expect(
      page.getByRole("img", { name: new RegExp(name, "i") }),
    ).toHaveCount(1);
});

test("it says what stays on the PC, and that materials don't", async ({
  page,
}) => {
  await installApiMocks(page);
  await page.goto("/app");

  await expect(
    page.getByText("What you have for upgrades, and Mora"),
  ).toBeVisible();
  const answer = page.getByText("Your UID, resin, Primogems");
  await expect(async () => {
    if (!(await answer.isVisible()))
      await page.getByText("What stays on my PC?").click();
    await expect(answer).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(answer).not.toContainText("material");
});

/** Serves a small stand-in video and lists what was asked for. */
async function openWithVideo(page: Page, broken = false): Promise<string[]> {
  const asked: string[] = [];
  await installApiMocks(page);
  await page.route("**/desktop-app/*.mp4", (route) => {
    asked.push(route.request().url());
    return broken
      ? route.fulfill({ status: 404 })
      : route.fulfill({ path: "tests/fixtures/clip.webm" });
  });
  await page.goto("/app");
  return asked;
}
const picture = (page: Page) =>
  page.getByRole("img", { name: "The app's pickup card" });
const paused = (page: Page) =>
  page.locator("video").evaluate((v: HTMLVideoElement) => v.paused);

test("the pickup video plays once it's on screen and can be paused", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const asked = await openWithVideo(page);
  await expect(
    page.getByRole("button", { name: "Pause video" }),
  ).toBeAttached();
  expect(asked).toEqual([]);

  await picture(page).scrollIntoViewIfNeeded();
  await expect(page.locator("video.ready")).toBeVisible();
  await expect.poll(() => paused(page)).toBe(false);

  // Off screen it stops, and it goes on when it's back.
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => paused(page)).toBe(true);
  await picture(page).scrollIntoViewIfNeeded();
  await expect.poll(() => paused(page)).toBe(false);

  await page.getByRole("button", { name: "Pause video" }).click();
  await expect.poll(() => paused(page)).toBe(true);
  await page.getByRole("button", { name: "Play video" }).click();
  await expect.poll(() => paused(page)).toBe(false);
});

test("with reduced motion the finished card stays until Play", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const asked = await openWithVideo(page);
  await picture(page).scrollIntoViewIfNeeded();
  const play = page.getByRole("button", { name: "Play video" });
  await expect(play).toBeVisible();
  await expect(page.locator("video")).toHaveCount(0);
  expect(asked).toEqual([]);

  await play.click();
  await expect.poll(() => paused(page)).toBe(false);
});

test("the clip doesn't start by itself with Animations off in Settings", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() =>
    localStorage.setItem(
      "displayPreferences",
      JSON.stringify({ animationsEnabled: false }),
    ),
  );
  const asked = await openWithVideo(page);
  await expect(page.getByRole("button", { name: "Play video" })).toBeAttached();
  await picture(page).scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await expect(page.locator("video")).toHaveCount(0);
  expect(asked).toEqual([]);
});

test("the finished card stays when the video can't load", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const asked = await openWithVideo(page, true);
  await picture(page).scrollIntoViewIfNeeded();
  await expect.poll(() => asked.length).toBeGreaterThan(0);
  await expect(page.locator("video")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /video$/ })).toHaveCount(0);
  await expect(picture(page)).toBeVisible();
});

test("the download goes to our releases", async ({ page }) => {
  // The newest installer, or the releases page when GitHub can't be reached.
  const res = await page.request.get("/app/download", { maxRedirects: 0 });
  expect(res.status()).toBe(302);
  expect(res.headers().location).toMatch(
    /^https:\/\/github\.com\/woopxwoop\/lightkeepers-sync-releases\/releases\//,
  );
});
