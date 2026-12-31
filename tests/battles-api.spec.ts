import { test, expect } from "@playwright/test";
test("Battles requires a session", async ({ request }) => {
  const response = await request.get("/api/battles?account=someone-else", {
    headers: { Accept: "application/json", "CF-Connecting-IP": "192.0.2.93" },
  });
  expect(response.status()).toBe(401);
});
