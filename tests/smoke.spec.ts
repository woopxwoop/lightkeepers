import { test, expect } from "@playwright/test";
import { PRODUCTION_BUILD } from "./helpers";

// Verifies that all main routes render without SSR crashes or blank pages.

test("playwright E2E fixtures are active on /api/static", async ({
  request,
}) => {
  const res = await request.get("/api/static");
  expect(res.status()).toBe(200);
  expect(res.headers()["x-playwright-e2e"]).toBe("1");
  const body = await res.json();
  expect(body.allTeamsAbyss?.[0]?.team_key).toBe("test-abyss-top");
});

const routes: Array<
  | { path: string; kind: "nav" }
  | { path: string; kind: "heading"; name: string }
> = [
  { path: "/", kind: "nav" },
  { path: "/tools/abyss", kind: "heading", name: "Spiral Abyss" },
  { path: "/tools/stygian", kind: "heading", name: "Stygian Onslaught" },
  { path: "/tools/theater", kind: "heading", name: "Imaginarium Theater" },
  { path: "/tools/pulls", kind: "heading", name: "Pull Suggestions" },
  // Settings has a second <nav> for sections — assert the page title instead.
  { path: "/settings", kind: "heading", name: "Settings" },
];

const legacyRedirects = [
  { from: "/settings?tab=inventory", to: "/inventory" },
  { from: "/settings/inventory", to: "/inventory" },
  { from: "/settings?tab=display", to: "/settings#display" },
  { from: "/settings?tab=account", to: "/settings#account" },
  { from: "/settings/display", to: "/settings#display" },
  { from: "/abyss", to: "/tools/abyss" },
  { from: "/stygian", to: "/tools/stygian" },
  { from: "/stygian/enemies", to: "/tools/stygian/enemies" },
  { from: "/stygian/enemies/42", to: "/tools/stygian/enemies/42" },
  { from: "/calculator", to: "/tools/planner" },
  { from: "/pulls", to: "/tools/pulls" },
] as const;

for (const { from, to } of legacyRedirects) {
  test(`${from} redirects to ${to}`, async ({ request }) => {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    const location = new URL(res.headers().location, res.url());
    expect(location.pathname + location.hash).toBe(to);
  });
}

test("/history opens its first page", async ({ page }) => {
  await page.goto("/history");
  const [url, name] = PRODUCTION_BUILD
    ? [/\/history\/battles$/, "Battle history"]
    : [/\/history\/pulls$/, "Pull history"];
  await expect(page).toHaveURL(url);
  await expect(page.getByRole("heading", { name })).toBeVisible();
});

for (const route of routes) {
  test(`${route.path} loads`, async ({ page }) => {
    const response = await page.goto(route.path);
    expect(response?.status()).toBeLessThan(500);

    if (route.kind === "heading") {
      await expect(page.getByRole("heading", { name: route.name })).toBeVisible(
        { timeout: 15_000 },
      );
    } else {
      await expect(page.getByRole("navigation").first()).toBeVisible();
    }
  });
}

test("the home page links to the desktop app, with its picture on wide screens only", async ({
  page,
}) => {
  const pictures: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/desktop-app/")) pictures.push(request.url());
  });
  const link = page.getByRole("link", { name: /^Desktop app/ });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "load" });
  await expect(link).toHaveAttribute("href", "/app");
  await expect(link).toContainText("open beta for Windows");
  await expect(link.locator("img")).toBeHidden();
  expect(pictures).toEqual([]);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(link.locator("img")).toBeVisible();
  await expect.poll(() => pictures.length).toBe(1);
});

test("the home page starts a new visitor on Characters, in edit mode", async ({
  page,
}) => {
  await page.route("**/api/auth/get-session*", (route) =>
    route.fulfill({ json: null }),
  );
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const card = page.getByRole("link", { name: /New\? Start here/ });
  await expect(card).toContainText("Characters");
  await expect(page.locator(".feature-card")).toHaveCount(6);
  await card.click();
  await expect(page).toHaveURL(/\/characters\?edit=1/);
});
