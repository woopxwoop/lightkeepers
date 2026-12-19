import assert from "node:assert/strict";
import { test } from "node:test";
import { isLocalHost, isLocalUrl } from "./local-host.js";

test("loopback hostnames are local", () => {
  for (const host of ["localhost", "app.localhost", "127.0.0.1", "[::1]"]) {
    assert.equal(isLocalHost(host), true, host);
  }
});

test("deployed hostnames are not local", () => {
  for (const host of ["lightkeepers.moe", "localhost.example.com", ""]) {
    assert.equal(isLocalHost(host), false, host);
  }
});

test("URLs are judged by hostname; missing or malformed ones are not local", () => {
  assert.equal(isLocalUrl("http://localhost:5173"), true);
  assert.equal(isLocalUrl("http://[::1]:3000"), true);
  assert.equal(isLocalUrl("https://lightkeepers.moe"), false);
  assert.equal(isLocalUrl(undefined), false);
  assert.equal(isLocalUrl("not a url"), false);
});
