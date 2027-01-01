import { test, expect } from "@playwright/test";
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

  await page.getByRole("link", { name: "Is it safe to use?" }).click();
  await expect(
    page.getByText("terms don't allow third-party tools"),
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

test("the pickup counter counts up to the goal", async ({ page }) => {
  await installApiMocks(page);
  await page.goto("/app");

  const pick = page.getByRole("button", { name: "Pick up a Qingxin" });
  const card = page.getByRole("status").filter({ hasText: "Qingxin" });
  await expect(async () => {
    if (await pick.isVisible()) await pick.click({ timeout: 500 });
    await expect(card).toContainText("Reached", { timeout: 100 });
  }).toPass();
  await expect(card).toContainText("168 / 168");
});

test("the download goes to our releases", async ({ page }) => {
  // The newest installer, or the releases page when GitHub can't be reached.
  const res = await page.request.get("/app/download", { maxRedirects: 0 });
  expect(res.status()).toBe(302);
  expect(res.headers().location).toMatch(
    /^https:\/\/github\.com\/woopxwoop\/lightkeepers-sync-releases\/releases\//,
  );
});
