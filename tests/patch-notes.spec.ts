import { expect, test, type Page } from "@playwright/test";
import { installApiMocks } from "./helpers";

const CLIPS = "2026-01-01-e2e-clips";
const PLAIN = "2026-12-19-imaginarium-theater";
const PIXEL = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==",
  "base64",
);

/** Opens a page where `slug` is the newest note. Returns the videos it loads. */
async function open(
  page: Page,
  slug: string,
  { path = "/", broken = false } = {},
) {
  const videos: string[] = [];
  await installApiMocks(page);
  await page.route("**/missing-clip/**", (route) => {
    const file = new URL(route.request().url()).pathname.split("/").pop()!;
    if (!file.endsWith(".mp4"))
      return route.fulfill({ body: PIXEL, contentType: "image/gif" });
    if (videos.at(-1) !== file) videos.push(file);
    return broken
      ? route.fulfill({ status: 404 })
      : route.fulfill({ path: "tests/fixtures/clip.webm" });
  });
  await page.context().addCookies([
    {
      name: "e2e_patch_note",
      value: slug,
      url: test.info().project.use.baseURL!,
    },
  ]);
  await page.goto(path);
  return videos;
}

const popup = (page: Page) => page.getByRole("dialog", { name: "Test clips" });
/** Whether the clip on show is really playing. */
const playing = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("video")].map((v) => !v.paused),
  );

test("the popup steps through a note's clips by keyboard", async ({ page }) => {
  const videos = await open(page, CLIPS);
  const dialog = popup(page);
  const title = dialog.locator("div:not([inert]) > h2");
  await expect(dialog.getByRole("button", { name: "Got it" })).toBeFocused();
  await expect(title).toHaveText("First clip");
  await expect(dialog.getByText("Look at the top.")).toBeVisible();
  await expect(dialog.getByText("Look in the menu.")).toBeHidden();
  await expect.poll(() => playing(page)).toEqual([true]);
  expect(videos).toEqual(["e2e-one-wide.mp4"]);

  const next = dialog.getByRole("button", { name: "Next" });
  await page.keyboard.press("Shift+Tab");
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(title).toHaveText("Second clip");
  await expect.poll(() => playing(page)).toEqual([false, true]);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(title).toHaveText("Third clip");
  await expect(next).toBeFocused();
  await expect.poll(() => playing(page)).toEqual([false, false, true]);

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.reload();
  await page.waitForTimeout(1200);
  await expect(dialog).toBeHidden();
});

test("Tab goes round every control on show, both ways", async ({ page }) => {
  await open(page, CLIPS);
  const dialog = popup(page);
  await expect(dialog.getByRole("button", { name: "Got it" })).toBeFocused();
  const round = [
    "Close",
    "Read note",
    "Previous",
    "First clip",
    "Second clip",
    "Third clip",
    "Next",
    "Got it",
  ];
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return el?.getAttribute("aria-label") ?? el?.textContent?.trim();
    });
  for (const name of round) {
    await page.keyboard.press("Tab");
    expect(await focused()).toBe(name);
  }
  for (const name of round.toReversed().slice(1)) {
    await page.keyboard.press("Shift+Tab");
    expect(await focused()).toBe(name);
  }
});

test("a phone gets the phone cut and words", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const videos = await open(page, CLIPS);
  await expect(popup(page).getByText("Look in the menu.")).toBeVisible();
  await expect.poll(() => videos).toEqual(["e2e-one-phone.mp4"]);
});

test("reduced motion shows a still until Play is pressed", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const videos = await open(page, CLIPS);
  const play = popup(page).getByRole("button", { name: "Play First clip" });
  await expect(play).toBeVisible();
  await expect
    .poll(() =>
      popup(page)
        .getByRole("img", { name: "First clip" })
        .evaluate((img: HTMLImageElement) => img.currentSrc),
    )
    .toContain("e2e-one-wide-result.webp");
  expect(videos).toEqual([]);
  await play.click();
  await expect.poll(() => videos).toEqual(["e2e-one-wide.mp4"]);
  // It runs once, then the still is back.
  await expect(play).toBeVisible();
});

test("a video that fails leaves its still, and Got it works", async ({
  page,
}) => {
  const videos = await open(page, CLIPS, { broken: true });
  await expect.poll(() => videos.length).toBe(1);
  await expect(page.locator("video")).toHaveCount(0);
  await expect(
    popup(page).getByRole("img", { name: "First clip" }),
  ).toBeVisible();
  await popup(page).getByRole("button", { name: "Got it" }).click();
  await expect(popup(page)).toBeHidden();
});

test("a note without clips keeps the plain popup and page", async ({
  page,
}) => {
  await open(page, PLAIN);
  const dialog = page.getByRole("dialog", { name: "Imaginarium Theater" });
  await expect(dialog.getByText("Patch notes")).toBeVisible();
  await dialog.getByRole("link", { name: "Read note" }).click();
  await expect(page).toHaveURL(new RegExp(PLAIN));
  await expect(dialog).toBeHidden();
  await expect(page.locator(".note-body h2").first()).toBeVisible();
  await expect(page.locator(".note-body picture")).toHaveCount(0);
});

test("the note page loads each clip when it is scrolled to", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 620 });
  const videos = await open(page, CLIPS, { path: `/patch-notes/${CLIPS}` });
  await expect(page.locator(".note-body").getByRole("img")).toHaveCount(3);
  await expect.poll(() => videos).toEqual(["e2e-one-wide.mp4"]);
  await page.getByRole("img", { name: "Third clip" }).scrollIntoViewIfNeeded();
  await expect.poll(() => videos).toContain("e2e-three-wide.mp4");
});
