import { test, expect } from "@playwright/test";

// These requests represent a desktop client. Keep its per-minute budget
// separate from browser traffic on the same local server.
test.use({ extraHTTPHeaders: { "CF-Connecting-IP": "192.0.2.1" } });

test("signed-out companion requests reject missing and invalid credentials", async ({
  request,
}) => {
  const pasted = "Bearer lksync_" + "a".repeat(43);
  for (const authorization of ["", "Bearer bad-key", pasted]) {
    const headers = {
      Accept: "application/json",
      ...(authorization ? { authorization } : {}),
    };
    for (const path of [
      "goals",
      "goals/choices",
      "materials",
      "endgame",
      "characters",
      "achievements",
    ]) {
      const response = await request.get("/api/sync/" + path, { headers });
      expect(response.status()).toBe(401);
      expect(await response.json()).toMatchObject({ message: "Unauthorized" });
    }
    const upload = await request.post("/api/sync/upload", {
      headers,
      data: { format: "GOOD" },
    });
    expect(upload.status()).toBe(401);
    const battles = await request.post("/api/sync/battle-records", {
      headers,
      data: {},
    });
    expect(battles.status()).toBe(401);
    const materials = await request.post("/api/sync/materials", {
      headers,
      data: { materials: { "202": 1 } },
    });
    expect(materials.status()).toBe(401);
    const change = await request.post("/api/sync/goals", {
      headers,
      data: { edit: "remove", id: "a" },
    });
    expect(change.status()).toBe(401);
    const appPulls = await request.post("/api/sync/pulls?v=1", {
      headers,
      data: {},
    });
    expect(appPulls.status()).toBe(401);
    // The browser's wish history still takes a session only.
    const pulls = await request.get("/api/pulls", { headers });
    expect(pulls.status()).toBe(401);
    const savePulls = await request.post("/api/pulls", { headers, data: {} });
    expect(savePulls.status()).toBe(401);
    const end = await request.delete("/api/sync/app", {
      headers: { ...headers, "content-type": "application/json" },
    });
    expect(end.status()).toBe(401);
  }
  const connect = await request.post("/api/sync/apps", {
    data: { account: "u1", name: "Desk", challenge: "c".repeat(43) },
  });
  expect(connect.status()).toBe(401);
  const trade = await request.post("/api/sync/app", {
    data: { code: "short", verifier: "v".repeat(43) },
  });
  expect(trade.status()).toBe(400);
});

test("Audit checks the format and app key before reading or changing data", async ({
  request,
}) => {
  const headers = {
    Accept: "application/json",
    "CF-Connecting-IP": "192.0.2.9",
  };
  for (const method of ["GET", "POST"]) {
    for (const [query, status] of [
      ["?v=0", 400],
      ["?v=1", 401],
      ["", 401],
    ] as const) {
      const response = await request.fetch("/api/sync/audit" + query, {
        method,
        headers,
        data: method === "POST" ? { id: "Furina", ignored: true } : undefined,
      });
      expect(response.status()).toBe(status);
      expect(response.headers()["cache-control"]).toContain("no-store");
    }
  }
});

test("desktop routes reject a bad format before reading credentials or data", async ({
  request,
}) => {
  for (const [method, path] of [
    ["GET", "sync/goals"],
    ["GET", "sync/goals/choices"],
    ["GET", "sync/materials"],
    ["GET", "sync/characters"],
    ["GET", "sync/achievements"],
    ["GET", "sync/endgame"],
    ["GET", "character-builds/Nahida"],
    ["POST", "sync/goals"],
    ["POST", "sync/materials"],
    ["POST", "sync/pulls"],
    ["POST", "sync/upload"],
    ["POST", "sync/battle-records"],
    ["POST", "sync/app"],
  ] as const) {
    const response = await request.fetch("/api/" + path + "?v=0", {
      method,
      headers: { Accept: "application/json" },
      data: method === "POST" ? {} : undefined,
    });
    expect(response.status()).toBe(400);
    expect((await response.json()).message).toContain("integer v");
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});
