import { test, expect } from "@playwright/test";
test("Battles follows History's production gate and requires a session in dev", async ({
  request,
}) => {
  const history = await request.get("/history", { maxRedirects: 0 });
  const response = await request.get("/api/battles?account=someone-else", {
    headers: { Accept: "application/json", "CF-Connecting-IP": "192.0.2.93" },
  });
  expect(response.status()).toBe(history.status() === 404 ? 404 : 401);
});
