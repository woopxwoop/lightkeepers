import { expect, type Page, type Route } from "@playwright/test";
import type {
  AbyssTeam,
  NearMissStygianPair,
  NearMissStygianTeam,
  StygianTeam,
} from "../src/lib/definitions";
import type { TierListPayload } from "../src/lib/boards/tierlist";
import {
  E2E_ABYSS_TEAM_BOTTOM,
  E2E_ABYSS_TEAM_TOP,
  E2E_EMPTY_ABYSS_ENEMIES,
  E2E_EMPTY_STYGIAN_ENEMIES,
  E2E_NEAR_MISS_SINGLE,
  E2E_STYGIAN_ENEMIES,
  E2E_STYGIAN_OWNED_BASELINE,
  E2E_STYGIAN_TEAM_BOTTOM,
  E2E_STYGIAN_TEAM_MIDDLE,
  E2E_STYGIAN_TEAM_TOP,
  e2eStaticPayload,
  e2eTheaterSeasons,
  e2eTierListPayload,
} from "../src/lib/e2e/fixtures";

/**
 * CI tests a production build, which leaves out pull history
 * (`hidden-pages.spec.ts` checks that) and the Audit's artifact checks.
 */
export const PRODUCTION_BUILD = !!process.env.CI;

/**
 * When the mocked Theater seasons are "now" and "next". Mid-month: near its
 * end, the game server may already be in the next one.
 */
export const THEATER_NOW = new Date(2026, 11, 15, 12);

/** Abyss teams with no shared members — solver can fill both halves. */
export const ABYSS_TEAM_TOP = E2E_ABYSS_TEAM_TOP;
export const ABYSS_TEAM_BOTTOM = E2E_ABYSS_TEAM_BOTTOM;

/** Stygian teams covering three fields without member collisions. */
export const STYGIAN_TEAM_TOP = E2E_STYGIAN_TEAM_TOP;
export const STYGIAN_TEAM_MIDDLE = E2E_STYGIAN_TEAM_MIDDLE;
export const STYGIAN_TEAM_BOTTOM = E2E_STYGIAN_TEAM_BOTTOM;

/** Owned Stygian team for /api/teams mocks on the Pulls page. */
export const STYGIAN_OWNED_BASELINE = E2E_STYGIAN_OWNED_BASELINE;

/**
 * Near-miss: Hu Tao missing from a high-usage team the roster almost fields.
 * avg_usage_rate clears MIN_PULL_TEAM_USAGE (10).
 */
export const NEAR_MISS_SINGLE = E2E_NEAR_MISS_SINGLE;

export const emptyAbyssEnemies = E2E_EMPTY_ABYSS_ENEMIES;
export const emptyStygianEnemies = E2E_EMPTY_STYGIAN_ENEMIES;
export const stygianEnemies = E2E_STYGIAN_ENEMIES;

type ApiMockOptions = {
  abyssTeams?: AbyssTeam[];
  stygianTeams?: StygianTeam[];
  allTeamsAbyss?: AbyssTeam[];
  allTeamsStygian?: StygianTeam[];
  nearMissTeams?: NearMissStygianTeam[];
  nearMissPairs?: NearMissStygianPair[];
  tierList?: TierListPayload;
};

/**
 * Mocks browser-side APIs after hydration.
 * SSR `/api/static` and layout characters are served from e2e fixtures when
 * the Playwright webServer sets PLAYWRIGHT_E2E=1 (see playwright.config.ts).
 */
export async function installApiMocks(
  page: Page,
  options: ApiMockOptions = {},
): Promise<void> {
  const abyssTeams = options.abyssTeams ?? [ABYSS_TEAM_TOP, ABYSS_TEAM_BOTTOM];
  const stygianTeams = options.stygianTeams ?? [
    STYGIAN_TEAM_TOP,
    STYGIAN_TEAM_MIDDLE,
    STYGIAN_TEAM_BOTTOM,
  ];
  const allTeamsAbyss = options.allTeamsAbyss ?? [
    ABYSS_TEAM_TOP,
    ABYSS_TEAM_BOTTOM,
  ];
  const allTeamsStygian = options.allTeamsStygian ?? [
    STYGIAN_TEAM_TOP,
    STYGIAN_TEAM_MIDDLE,
    STYGIAN_TEAM_BOTTOM,
  ];
  const nearMissTeams = options.nearMissTeams ?? [];
  const nearMissPairs = options.nearMissPairs ?? [];
  const tierList = options.tierList ?? e2eTierListPayload();

  // Abyss/Stygian show the most used teams until a roster is saved (same gate
  // as the home nudge). A saved guest roster with one entry
  // counts; every other character keeps its default (owned) flag. Seeded via
  // the pre-slot key so a spec's own `charactersOwned` init script (which runs
  // after this one) replaces it before the app migrates it into the slot.
  await page.addInitScript(() => {
    if (localStorage.getItem("lk:roster:guest")) return;
    if (localStorage.getItem("charactersOwned")) return;
    localStorage.setItem(
      "charactersOwned",
      JSON.stringify([{ name_id: "Furina", isOwned: true }]),
    );
  });

  await page.route("**/api/roster/weapons", async (route: Route) => {
    await route.fulfill({ json: { weapons: [] } });
  });
  await page.route("**/api/roster/artifacts", async (route: Route) => {
    await route.fulfill({ json: { artifacts: [] } });
  });
  await page.route("**/api/roster/materials", async (route: Route) => {
    await route.fulfill({ json: { account: null, saved: null } });
  });
  await page.route("**/api/roster", async (route: Route) => {
    await route.fulfill({ status: 401, body: "Unauthorized" });
  });

  // Every page asks for these when it is idle; an empty file marks nothing.
  await page.route("**/api/codes", (route: Route) =>
    route.fulfill({ json: { format: 1, updatedAt: null, codes: [] } }),
  );
  await page.route("**/api/teams", async (route: Route) => {
    if (process.env.PLAYWRIGHT_DEBUG_NET === "1" || process.env.CI) {
      // eslint-disable-next-line no-console
      console.log("[mock] /api/teams intercepted", route.request().method());
    }
    await route.fulfill({
      json: { abyssTeams, stygianTeams },
    });
  });

  await page.route("**/api/nearmiss", async (route: Route) => {
    if (process.env.PLAYWRIGHT_DEBUG_NET === "1" || process.env.CI) {
      // eslint-disable-next-line no-console
      console.log("[mock] /api/nearmiss intercepted", route.request().method());
    }
    await route.fulfill({
      json: { nearMissTeams, nearMissPairs },
    });
  });

  await page.route("**/api/tierlist", async (route: Route) => {
    await route.fulfill({ json: tierList });
  });

  // Hybrid waits on this; empty rows still seats via usage × affinity.
  await page.route("**/api/stygian-cheap-clears", async (route: Route) => {
    await route.fulfill({ json: { rows: [] } });
  });

  await page.route("**/api/stygian-clear-videos", async (route: Route) => {
    await route.fulfill({ json: { clears: [] } });
  });

  await page.route("**/api/theater", async (route: Route) => {
    await route.fulfill({ json: e2eTheaterSeasons(THEATER_NOW) });
  });

  const staticBase = e2eStaticPayload();
  await page.route("**/api/static", async (route: Route) => {
    await route.fulfill({
      json: {
        ...staticBase,
        allTeamsAbyss,
        allTeamsStygian,
        abyssEnemies: emptyAbyssEnemies,
        // Hybrid (default) needs boss ids; empty board never seats.
        stygianEnemies,
      },
    });
  });
}

/** Works whether this or `installApiMocks`'s roster seed runs first. */
export async function startWithoutRoster(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.removeItem("charactersOwned");
    localStorage.setItem("lk:roster:guest", "{}");
  });
}

/** Usage without a roster: short on the card, with a tooltip saying among whom. */
export async function expectOwnerShare(
  page: Page,
  count: number,
  percent: string,
): Promise<void> {
  const usage = page.getByRole("button", { name: /^\d+% usage$/ });
  await expect(usage).toHaveCount(count);
  const first = usage.first();
  await expect(first).toHaveText(new RegExp(`^${percent} usage`));
  const sentence = `Used by ${percent} of players who have this team`;
  const tip = page.getByRole("tooltip").filter({ hasText: sentence });
  await expect(tip).toHaveCount(0);

  await first.hover();
  await expect(tip).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);

  // Keyboard focus shows it too, and names it for screen readers.
  await page.keyboard.press("Tab");
  await first.focus();
  await expect(tip).toBeVisible();
  await expect(first).toHaveAccessibleDescription(sentence);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await first.blur();
}

/** Collect matching request URLs (path only) for lazy-load assertions. */
export function trackApiPaths(page: Page, paths: string[]): string[] {
  const hits: string[] = [];
  page.on("request", (req) => {
    try {
      const pathname = new URL(req.url()).pathname;
      if (paths.some((p) => pathname === p || pathname.endsWith(p))) {
        hits.push(pathname);
      }
    } catch {
      /* ignore */
    }
  });
  return hits;
}

/** ADR-0012: text under this size is neutral white; larger text stays warm. */
const LARGE_PX = 18;

/** Light text on the page whose color breaks the size rule. */
export const wrongText = (page: Page) =>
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
