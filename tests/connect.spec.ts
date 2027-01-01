import { expect, test, type Page } from "@playwright/test";
import { installApiMocks } from "./helpers";

const state = "s".repeat(43);
const challenge = "c".repeat(43);
const code = "k".repeat(43);
const address = `/connect?port=51234&state=${state}&challenge=${challenge}&name=Desk`;

/** What the app hears back on its port. */
async function listen(page: Page) {
  const heard: URL[] = [];
  await page.route("http://127.0.0.1:51234/**", (route) => {
    heard.push(new URL(route.request().url()));
    return route.fulfill({ contentType: "text/html", body: "Connected" });
  });
  return heard;
}

async function open(page: Page, path: string, signedIn = true) {
  await installApiMocks(page);
  await page.route("**/api/auth/get-session*", (route) =>
    route.fulfill({
      json: signedIn
        ? {
            user: { id: "u1", name: "Test User", email: "test@example.com" },
            session: { id: "s1", userId: "u1" },
          }
        : null,
    }),
  );
  await page.goto(path, { waitUntil: "domcontentloaded" });
}

test("allowing the app sends its code back to it", async ({ page }) => {
  const heard = await listen(page);
  let sent: unknown;
  await page.route("**/api/sync/apps", (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ json: { code } });
  });
  await open(page, address);
  await expect(page.getByText("test@example.com")).toBeVisible();
  await expect(page.getByText("The app can update your")).toContainText(
    "roster, materials, achievements, battles, planner goals and ignored characters",
  );
  await page.getByLabel("Name this computer").fill("Laptop");
  await page.getByRole("button", { name: "Allow" }).click();

  await expect(page.getByText("Connected")).toBeVisible();
  expect(sent).toEqual({ account: "u1", name: "Laptop", challenge });
  expect(Object.fromEntries(heard[0].searchParams)).toEqual({ code, state });
});

test("cancelling tells the app and allows nothing", async ({ page }) => {
  const heard = await listen(page);
  let asked = false;
  await page.route("**/api/sync/apps", (route) => {
    asked = true;
    return route.fulfill({ json: { code } });
  });
  await open(page, address);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect.poll(() => heard.length).toBe(1);
  expect(Object.fromEntries(heard[0].searchParams)).toEqual({
    error: "denied",
    state,
  });
  expect(asked).toBe(false);
});

test("a full account says to disconnect a computer", async ({ page }) => {
  const message = "Disconnect one of your 10 computers first.";
  await page.route("**/api/sync/apps", (route) =>
    route.fulfill({ status: 409, json: { message } }),
  );
  await open(page, address);
  await page.getByRole("button", { name: "Allow" }).click();
  await expect(page.getByRole("alert")).toHaveText(message);
  await expect(page.getByRole("button", { name: "Allow" })).toBeEnabled();
});

test("signed out, it signs in and returns to the request", async ({ page }) => {
  let callback = "";
  await page.route("**/api/auth/sign-in/social", (route) => {
    callback = route.request().postDataJSON().callbackURL;
    return route.fulfill({ json: {} });
  });
  await open(page, address, false);
  await expect(page.getByRole("button", { name: "Allow" })).toHaveCount(0);
  await page.getByRole("button", { name: "Continue with Discord" }).click();
  await expect.poll(() => callback).not.toBe("");
  const query = Object.fromEntries(
    new URL(callback, "http://x").searchParams.entries(),
  );
  expect(query).toEqual({ port: "51234", state, challenge, name: "Desk" });
});

test("opened without the app, it asks for nothing", async ({ page }) => {
  await open(page, "/connect");
  await expect(page.getByText("Press Connect in the")).toBeVisible();
  await expect(page.getByRole("button", { name: "Allow" })).toHaveCount(0);
});
