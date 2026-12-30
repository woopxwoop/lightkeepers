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

test("text on a cream fill stays readable whatever color the fill is", async ({
  page,
}) => {
  await installApiMocks(page);
  await page.goto("/settings", { waitUntil: "domcontentloaded" });
  const worst = await page.evaluate(() => {
    const canvas = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    })!;
    const light = (color: string) => {
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data]
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const root = document.documentElement;
    const text = document.body.appendChild(document.createElement("i"));
    text.style.color = "var(--display-ink)";
    // Between the two inks, where a soft switch gave gray.
    const fills = ["#af18e0"];
    for (let r = 0; r < 256; r += 51)
      for (let g = 0; g < 256; g += 51)
        for (let b = 0; b < 256; b += 51) fills.push(`rgb(${r}, ${g}, ${b})`);
    return fills
      .map((fill) => {
        root.style.setProperty("--display-color", fill);
        const pair = [light(fill), light(getComputedStyle(text).color)];
        const contrast =
          (Math.max(...pair) + 0.05) / (Math.min(...pair) + 0.05);
        return { fill, contrast };
      })
      .sort((a, b) => a.contrast - b.contrast)[0];
  });
  // Black or white alone can't promise more than 4.58 on every color.
  expect(worst.contrast, worst.fill).toBeGreaterThan(4.4);
});

/** Contrast of the text on each control that is filled when selected. */
const selectedContrast = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    })!;
    const light = (color: string) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data]
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const fill = light("#f4f1e8"); // --display-color
    return [
      ...document.querySelectorAll(
        "[aria-pressed=true], [aria-current], [aria-checked=true], .segment-active",
      ),
    ]
      .filter((el) => el.checkVisibility())
      .map((el) => ({ el, style: getComputedStyle(el) }))
      .filter(({ style }) => light(style.backgroundColor) === fill)
      .map(({ el, style }) => {
        const text = light(style.color);
        const [low, high] = [text, fill].sort((a, b) => a - b);
        return {
          name: el.textContent!.trim(),
          contrast: (high + 0.05) / (low + 0.05),
        };
      });
  });

for (const path of [
  "/inventory",
  "/settings",
  "/tools/abyss",
  "/tools/theater",
])
  test(`${path}: a player's own background leaves selected controls readable`, async ({
    page,
  }) => {
    await installApiMocks(page);
    await page.addInitScript(() =>
      localStorage.setItem(
        "displayPreferences",
        JSON.stringify({ themeColors: { "background-color": "#5eb8f5" } }),
      ),
    );
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle");
    await expect
      .poll(async () => (await selectedContrast(page)).length)
      .toBeGreaterThan(0);
    for (const { name, contrast } of await selectedContrast(page))
      expect(contrast, name).toBeGreaterThan(4.5);
  });
