import { test, expect, type Page } from "@playwright/test";
import { installApiMocks } from "./helpers";

/** ADR-0012: text under this size is neutral white; larger text stays warm. */
const LARGE_PX = 18;

/** Light text on the page whose color breaks the size rule. */
const wrongText = (page: Page) =>
  page.evaluate((largePx) => {
    const canvas = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    })!;
    const wrong = new Set<string>();
    let small = 0;
    let large = 0;
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent!.trim();
      const parent = walker.currentNode.parentElement!;
      // Only words and numbers: stars and arrows are icons.
      if (!/[\p{L}\p{N}]/u.test(text) || !parent.checkVisibility()) continue;
      const { fontSize, color } = getComputedStyle(parent);
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data;
      if (r < 140) continue; // dark text on a light or gold fill
      const isLarge = parseFloat(fontSize) >= largePx;
      if (isLarge) large++;
      else small++;
      const warm = r >= g && g >= b && r - b >= 8;
      const neutral = Math.max(r, g, b) - Math.min(r, g, b) <= 4;
      if (isLarge ? neutral : warm) wrong.add(`${fontSize} ${color} "${text}"`);
    }
    return { wrong: [...wrong], small, large };
  }, LARGE_PX);

for (const path of [
  "/characters",
  "/tools/planner",
  "/tools/abyss",
  "/settings",
])
  test(`${path}: small text is white, large text is warm`, async ({ page }) => {
    await installApiMocks(page);
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const found = await wrongText(page);
    expect(found.wrong).toEqual([]);
    expect(found.small).toBeGreaterThan(10);
    expect(found.large).toBeGreaterThan(0);
  });
