import assert from "node:assert/strict";
import { once } from "node:events";
import { request } from "node:http";
import { connect } from "node:net";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

import { openChronicleProxy } from "#lib/server/battle-chronicle-proxy.js";

test("blocks plaintext requests and CONNECT attempts outside the HoYoverse HTTPS allowlist", async () => {
  const proxy = await openChronicleProxy();
  try {
    const plain = await fetch(proxy.url);
    assert.equal(plain.status, 403);

    for (const host of [
      "lightkeepers.moe:443",
      "127.0.0.1:443",
      "hoyolab.com.example.org:443",
      "fakehoyolab.com:443",
      "act.hoyolab.com:80",
      "act.hoyolab.com:0443",
    ]) {
      const status = await new Promise<number | undefined>(
        (resolve, reject) => {
          const tunnel = request(proxy.url, { method: "CONNECT", path: host });
          tunnel.on("connect", (response, socket) => {
            socket.destroy();
            resolve(response.statusCode);
          });
          tunnel.on("error", reject);
          tunnel.setTimeout(1_000, () =>
            tunnel.destroy(new Error("CONNECT timed out")),
          );
          tunnel.end();
        },
      );
      assert.equal(status, 403, host);
    }
  } finally {
    await proxy.close();
  }
});

test("survives a browser resetting a refused tunnel", async () => {
  const proxy = await openChronicleProxy();
  try {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const socket = connect(Number(new URL(proxy.url).port), "127.0.0.1");
      socket.on("error", () => {});
      await once(socket, "connect");
      socket.write("CONNECT lightkeepers.moe:443 HTTP/1.1\r\nHost: x\r\n\r\n");
      await once(socket, "data");
      const closed = once(socket, "close");
      socket.resetAndDestroy();
      await closed;
    }
    // Let the resets reach the proxy while this test is still running.
    await delay(100);
    assert.equal((await fetch(proxy.url)).status, 403);
  } finally {
    await proxy.close();
  }
});
