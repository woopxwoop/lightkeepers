import { test, expect, type Page } from "@playwright/test";
import { installApiMocks } from "./helpers";

async function gotoSettings(page: Page, path = "/settings"): Promise<void> {
  await installApiMocks(page);
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
}

const index = (page: Page) =>
  page.getByRole("navigation", { name: "On this page" });

test("settings shows every section on one page", async ({ page }) => {
  await gotoSettings(page);

  for (const name of ["Sign-in & sync", "Import & export", "Display"]) {
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
  }
  // No account to delete while signed out.
  await expect(
    page.getByRole("heading", { name: "Delete account" }),
  ).toHaveCount(0);
});

test("a linked section is in view and marked in the index", async ({
  page,
}) => {
  await gotoSettings(page, "/settings#display");
  await expect(
    page.getByRole("heading", { name: "Display", exact: true }),
  ).toBeInViewport();
  await expect(index(page).locator("[aria-current]")).toHaveText("Display");
});

test("the index glides to a section and puts it under the nav", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1100 });
  await gotoSettings(page);
  for (const [label, id] of [
    ["Display", "display"],
    ["Import & export", "import"],
  ]) {
    await page.evaluate(() => {
      const seen = new Set<number>();
      Object.assign(window, { seen });
      addEventListener("scroll", () => seen.add(Math.round(scrollY)));
    });
    await index(page).getByRole("link", { name: label }).click();
    await expect
      .poll(() =>
        page.locator(`#${id}`).evaluate((el) => {
          const margin = parseFloat(getComputedStyle(el).scrollMarginTop);
          return Math.abs(el.getBoundingClientRect().top - margin);
        }),
      )
      .toBeLessThan(2);
    const steps = await page.evaluate(
      () => (window as unknown as { seen: Set<number> }).seen.size,
    );
    expect(steps).toBeGreaterThan(4);
    await expect(index(page).locator("[aria-current]")).toHaveText(label);
  }
});

for (const [from, to] of [
  ["/settings?tab=display", "/settings#display"],
  ["/settings?tab=account", "/settings#account"],
  ["/settings/display", "/settings#display"],
]) {
  test(`${from} redirects to ${to}`, async ({ request }) => {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status()).toBe(308);
    expect(res.headers()["location"]).toContain(to);
  });
}

test("display choices are saved", async ({ page }) => {
  await gotoSettings(page);
  const portrait = page.getByRole("button", { name: "Portrait" });
  await portrait.click();
  await expect(portrait).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(portrait).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Headshot", exact: true }),
  ).toHaveCount(0);
});

test("a saved headshot choice falls back to TCG cards", async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "displayPreferences",
      JSON.stringify({ iconStyle: "enka" }),
    ),
  );
  await gotoSettings(page);
  await expect(page.getByRole("button", { name: "TCG card" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("the emote pack turns on, and your own pick joins it", async ({
  page,
}) => {
  await gotoSettings(page);
  await page.route("**/api/emotes", (route) =>
    route.fulfill({
      json: { Furina: [{ id: "e28001", name: "How Shocking!", set: 28 }] },
    }),
  );
  const pack = page.getByRole("button", { name: "Dev’s picks" });
  await expect(pack).toHaveAttribute("aria-pressed", "false");
  await pack.click();
  await expect(pack).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "Pick your own…" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Furina" }).click();
  await dialog.getByRole("button", { name: "How Shocking!" }).click();
  await page.keyboard.press("Escape");
  await expect(
    page
      .getByRole("button", { name: "Choose an emote for Furina" })
      .locator('img[src*="e28001"]'),
  ).toBeVisible();
  await expect(page.getByText("You picked 1 yourself")).toBeVisible();

  // Closing the dialog also steps back off its history entry (ADR-0020); a
  // reload fired in the same instant is cancelled by that step.
  await expect
    .poll(() => page.evaluate(() => history.state?.["lk:modal-depth"] ?? 0))
    .toBe(0);
  await page.reload();
  await expect(pack).toHaveAttribute("aria-pressed", "true");
});

test("a GOOD file imports from the page, and a bad one says why", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const config = (level: number, ascension: number, talent: number) => ({
      level,
      ascension,
      talents: { normal: talent, skill: talent, burst: talent },
    });
    const goal = {
      id: "g1",
      kind: "character",
      name_id: "Bennett",
      start: config(1, 0, 1),
      target: config(90, 6, 9),
    };
    const data = { version: 1, goals: [goal], selectedId: "g1" };
    const slot = { v: 1, data, dirty: false, server: { state: "unseen" } };
    localStorage.setItem("lk:goals:guest", JSON.stringify(slot));
  });
  await gotoSettings(page);
  const input = page.getByLabel("GOOD file", { exact: true });
  const pick = (body: string) =>
    input.setInputFiles({
      name: "good.json",
      mimeType: "application/json",
      buffer: Buffer.from(body),
    });

  await pick("not json");
  await expect(page.getByRole("alert")).toHaveText("Could not parse JSON.");

  await pick(
    JSON.stringify({
      format: "GOOD",
      version: 2,
      source: "test",
      characters: [
        {
          key: "Bennett",
          level: 80,
          constellation: 6,
          ascension: 6,
          talent: { auto: 1, skill: 8, burst: 10 },
        },
      ],
    }),
  );
  await expect(page.getByText(/^Imported \d+ owned character/)).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  // The planner goal now starts from the imported levels.
  const goal = await page.evaluate(
    () => JSON.parse(localStorage.getItem("lk:goals:guest")!).data.goals[0],
  );
  expect(goal.start).toEqual({
    level: 80,
    ascension: 6,
    talents: { normal: 1, skill: 8, burst: 10 },
  });
  expect(goal.target.level).toBe(90);
  expect(goal.target.talents).toEqual({ normal: 9, skill: 9, burst: 10 });
});

/**
 * A signed-in page on mocked routes. `deleteUser` answers the delete request;
 * a 200 ends the session and drops the stored roster, as the server does.
 */
async function gotoSignedIn(
  page: Page,
  /** `lost`: the server deletes the account but its reply never arrives. */
  deleteUser: { status: number; body: object } | "lost" | "unreachable",
) {
  // An empty guest slot, so the shared mocks don't seed a roster that differs
  // from the account's and open the conflict popup.
  await page.addInitScript(() => {
    if (localStorage.getItem("lk:roster:guest")) return;
    localStorage.setItem("lk:roster:guest", "{}");
  });
  await installApiMocks(page);
  const state = {
    signedIn: true,
    user: { id: "u1", email: "test@example.com" },
    /** The account's rows are gone from the server. */
    gone: false,
    deletes: 0,
    rosterWrites: 0,
    confirmedAccount: "",
    hasSyncKey: false,
    syncKeyChanges: [] as [string, unknown][],
    apps: [] as object[],
    disconnected: [] as unknown[],
  };
  await page.route("**/api/auth/get-session*", (route) =>
    route.fulfill({
      json: state.signedIn
        ? {
            user: { name: "Test User", ...state.user },
            session: { id: `s-${state.user.id}`, userId: state.user.id },
          }
        : null,
    }),
  );
  await page.route("**/api/account-deleted", (route) => {
    expect(route.request().postDataJSON()).toEqual({
      account: state.confirmedAccount,
    });
    return route.fulfill({ json: { deleted: state.gone } });
  });
  await page.route("**/api/auth/sign-out", (route) =>
    route.fulfill({ json: { success: true } }),
  );
  await page.route("**/api/auth/delete-user", (route) => {
    state.deletes += 1;
    state.confirmedAccount =
      route.request().headers()["x-confirmed-account"] ?? "";
    if (deleteUser === "lost") {
      state.signedIn = false;
      state.gone = true;
    }
    if (typeof deleteUser === "string") return route.abort();
    if (deleteUser.status === 200) state.signedIn = false;
    return route.fulfill({ status: deleteUser.status, json: deleteUser.body });
  });
  await page.route("**/api/roster", (route) => {
    if (!state.signedIn) return route.fulfill({ status: 401, json: {} });
    if (route.request().method() !== "GET") state.rosterWrites += 1;
    return route.fulfill({
      json: {
        account: state.user.id,
        rev: "2026-01-01T00:00:00.000Z",
        roster: [{ name_id: "bennett", isOwned: true, progress: null }],
      },
    });
  });
  await page.route("**/api/sync/apps", (route) => {
    if (route.request().method() === "DELETE") {
      state.disconnected.push(route.request().postDataJSON());
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ json: { apps: state.apps } });
  });
  await page.route("**/api/sync/key", (route) => {
    const method = route.request().method();
    const info = { createdAt: "2026-01-01T00:00:00.000Z", lastUsedAt: null };
    if (method !== "GET") {
      state.syncKeyChanges.push([method, route.request().postDataJSON()]);
      state.hasSyncKey = method === "POST";
    }
    return route.fulfill({
      json: {
        info: state.hasSyncKey ? info : null,
        ...(method === "POST" ? { key: `lksync_${"a".repeat(43)}` } : {}),
      },
    });
  });
  await page.route("**/api/calculator-goals", (route) =>
    state.signedIn
      ? route.fulfill({
          json: { account: state.user.id, rev: null, goals: null },
        })
      : route.fulfill({ status: 401, json: {} }),
  );
  await page.goto("/settings", { waitUntil: "domcontentloaded" });
  await expect(page.getByText("test@example.com")).toBeVisible();
  return state;
}

async function confirmDelete(page: Page) {
  const section = page.locator("#delete");
  await section.getByRole("button", { name: "Delete account…" }).click();
  const submit = section.getByRole("button", {
    name: "Delete account",
    exact: true,
  });
  await expect(submit).toBeDisabled();
  await page.getByLabel(/Type delete to confirm/).fill("delete");
  await submit.click();
}

const storedRoster = (page: Page, slot: string) =>
  page.evaluate((key) => localStorage.getItem(key), `lk:roster:${slot}`);

test("deleting the account signs out and keeps this browser's roster", async ({
  page,
}) => {
  const state = await gotoSignedIn(page, {
    status: 200,
    body: { success: true, message: "User deleted" },
  });
  await confirmDelete(page);

  await expect(page.getByText("Your account was deleted.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  expect(state.deletes).toBe(1);
  expect(state.confirmedAccount).toBe("u1");
  expect(state.rosterWrites).toBe(0);
  expect(await storedRoster(page, "guest")).toContain("bennett");
  expect(await storedRoster(page, "u1")).toBeNull();
});

test("a lost reply still finishes the deletion", async ({ page }) => {
  await gotoSignedIn(page, "lost");
  await confirmDelete(page);

  await expect(page.getByText("Your account was deleted.")).toBeVisible();
  expect(await storedRoster(page, "guest")).toContain("bennett");
  expect(await storedRoster(page, "u1")).toBeNull();
});

test("a request with no answer doesn't claim either result", async ({
  page,
}) => {
  const state = await gotoSignedIn(page, "unreachable");
  await confirmDelete(page);

  const alert = page.locator("#delete").getByRole("alert");
  await expect(alert).toContainText("may or may not", { timeout: 15_000 });
  expect(await storedRoster(page, "u1")).toContain("bennett");

  // It had gone through after all: trying again finds that out.
  state.signedIn = false;
  state.gone = true;
  await page
    .locator("#delete")
    .getByRole("button", { name: "Delete account", exact: true })
    .click();
  await expect(page.getByText("Your account was deleted.")).toBeVisible();
  expect(state.deletes).toBe(1);
  expect(await storedRoster(page, "guest")).toContain("bennett");
});

test("a sign-out in another tab isn't taken for a deletion", async ({
  page,
}) => {
  const state = await gotoSignedIn(page, "unreachable");
  const asked = page.waitForRequest("**/api/account-deleted");
  await confirmDelete(page);
  await asked;
  state.signedIn = false;

  const alert = page.locator("#delete").getByRole("alert");
  await expect(alert).toContainText("may or may not", { timeout: 15_000 });
  await expect(page.getByText("Your account was deleted.")).toHaveCount(0);
  expect(await storedRoster(page, "u1")).toContain("bennett");
  expect(await storedRoster(page, "guest")).not.toContain("bennett");
});

for (const keepFirst of [true, false]) {
  test(`an unconfirmed deletion doesn't carry to the next account (${keepFirst ? "cancelled" : "left open"})`, async ({
    page,
  }) => {
    const state = await gotoSignedIn(page, "unreachable");
    await confirmDelete(page);
    const section = page.locator("#delete");
    await expect(section.getByRole("alert")).toContainText("may or may not", {
      timeout: 15_000,
    });
    if (keepFirst) {
      await section.getByRole("button", { name: "Keep account" }).click();
    }

    // Another tab signs in as someone else, and Better Auth tells this one.
    state.user = { id: "u2", email: "second@example.com" };
    await page.evaluate(() =>
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "better-auth.message",
          newValue: JSON.stringify({ event: "session", data: {} }),
        }),
      ),
    );
    await expect(page.getByText("second@example.com")).toBeVisible();
    await expect(page.getByLabel(/Type delete to confirm/)).toHaveCount(0);
    await expect(section.getByRole("alert")).toHaveCount(0);

    await confirmDelete(page);
    await expect.poll(() => state.deletes).toBe(2);
    expect(state.confirmedAccount).toBe("u2");
  });
}

test("an old sign-in deletes nothing and says to sign in again", async ({
  page,
}) => {
  await gotoSignedIn(page, {
    status: 400,
    body: { code: "SESSION_EXPIRED", message: "Session expired." },
  });
  await confirmDelete(page);

  await expect(page.getByRole("alert")).toContainText("sign back in");
  await expect(page.getByText("test@example.com")).toBeVisible();
  expect(await storedRoster(page, "u1")).toContain("bennett");
});

test("deleting says so when this browser can't keep the account's copy", async ({
  page,
}) => {
  await gotoSignedIn(page, {
    status: 200,
    body: { success: true, message: "User deleted" },
  });
  // Two signed-out copies are already waiting for an answer, so the account's
  // characters can't move in beside them. The goals still can.
  const roster = [{ name_id: "xiangling", isOwned: true, progress: null }];
  await page.evaluate((data) => {
    const server = { state: "unseen" };
    const ask = { source: "device", remote: data, server, dirty: false };
    localStorage.setItem(
      "lk:roster:guest",
      JSON.stringify({ v: 1, data, dirty: false, server, ask }),
    );
  }, roster);
  await confirmDelete(page);

  const note = page.locator("#delete").getByRole("status");
  await expect(note).toContainText("couldn’t keep the account’s characters.");
  await expect(note).not.toContainText("still has your characters");
  // The waiting copy was not replaced, and the account's was not dropped.
  expect(await storedRoster(page, "guest")).toContain("xiangling");
  expect(await storedRoster(page, "u1")).toContain("bennett");
});

test("a sync key is shown once and can be revoked", async ({ page }) => {
  const state = await gotoSignedIn(page, { status: 200, body: {} });
  const warning = page.getByText(
    "Unofficial. HoYoverse doesn't allow third-party tools. Use at your own risk.",
    { exact: true },
  );

  await expect(warning).toBeVisible();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  const key = page.getByLabel("New sync key");
  await expect(key).toHaveValue(/^lksync_/);
  await expect(page.getByText("Not used yet")).toBeVisible();

  await page.reload({ waitUntil: "domcontentloaded" });
  const revoke = page.getByRole("button", { name: "Revoke" });
  await expect(revoke).toBeVisible();
  await expect(warning).toBeVisible();
  await expect(key).toHaveCount(0);

  await revoke.click();
  await expect(
    page.getByRole("button", { name: "Create", exact: true }),
  ).toBeVisible();
  expect(state.syncKeyChanges).toEqual([
    ["POST", { account: "u1" }],
    ["DELETE", { account: "u1" }],
  ]);
});

test("a connected computer can be disconnected", async ({ page }) => {
  const state = await gotoSignedIn(page, "unreachable");
  const app = { createdAt: "2026-01-01T00:00:00.000Z", lastUsedAt: null };
  state.apps = [
    { id: "1", name: "Desk", ...app },
    { id: "2", name: "Laptop", ...app },
  ];
  await page.reload();
  await page.getByRole("button", { name: "Disconnect Desk" }).click();
  await expect(page.getByText("Desk", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Laptop", { exact: true })).toBeVisible();
  expect(state.disconnected).toEqual([{ account: "u1", id: "1" }]);

  // Connected in another tab, then back to this one.
  state.apps = [{ id: "3", name: "Tablet", ...app }];
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(page.getByText("Tablet", { exact: true })).toBeVisible();
});

test("signed out, there is no sync key and companion requests are refused", async ({
  page,
  request,
}) => {
  await gotoSettings(page);
  await expect(page.getByText("Sync key")).toHaveCount(0);
  const upload = await request.post("/api/sync/upload", {
    data: { format: "GOOD" },
  });
  expect(upload.status()).toBe(401);
  const battles = await request.post("/api/sync/battle-records", { data: {} });
  expect(battles.status()).toBe(401);
  for (const authorization of ["", "Bearer bad-key"]) {
    const goals = await request.get("/api/sync/goals", {
      headers: {
        Accept: "application/json",
        ...(authorization ? { authorization } : {}),
      },
    });
    expect(goals.status()).toBe(401);
    expect(await goals.json()).toMatchObject({ message: "Unauthorized" });
    const endgame = await request.get("/api/sync/endgame", {
      headers: authorization ? { authorization } : {},
    });
    expect(endgame.status()).toBe(401);
  }
  // Only a connected app's key may change goals.
  const secret = "a".repeat(43);
  for (const [authorization, status] of [
    ["", 401],
    [`Bearer lksync_${secret}`, 403],
  ] as const) {
    const headers = { authorization };
    const change = await request.post("/api/sync/goals", {
      headers,
      data: { edit: "remove", id: "a" },
    });
    expect(change.status()).toBe(status);
    const choices = await request.get("/api/sync/goals/choices", { headers });
    expect(choices.status()).toBe(status);
  }
  const key = await request.post("/api/sync/key", { data: { account: "u1" } });
  expect(key.status()).toBe(401);
  const connect = await request.post("/api/sync/apps", {
    data: { account: "u1", name: "Desk", challenge: "c".repeat(43) },
  });
  expect(connect.status()).toBe(401);
  const trade = await request.post("/api/sync/app", {
    data: { code: "short", verifier: "v".repeat(43) },
  });
  expect(trade.status()).toBe(400);
  // A pasted key isn't an app key, so it can't be ended this way.
  const end = await request.delete("/api/sync/app", {
    headers: {
      authorization: `Bearer lksync_${"a".repeat(43)}`,
      "content-type": "application/json",
    },
  });
  expect(end.status()).toBe(401);
});
