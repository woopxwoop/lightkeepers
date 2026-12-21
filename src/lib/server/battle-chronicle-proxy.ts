import { once } from "node:events";
import { createServer } from "node:http";
import { connect } from "node:net";
import type { Duplex } from "node:stream";

const hoyoDomains = ["hoyolab.com", "hoyoverse.com", "hoyo.link"];

function tunnelHost(authority: string | undefined) {
  const match = /^([a-z0-9-]+(?:\.[a-z0-9-]+)+):443$/i.exec(authority ?? "");
  const host = match?.[1]?.toLowerCase();
  return host &&
    hoyoDomains.some((domain) => host === domain || host.endsWith(`.${domain}`))
    ? host
    : undefined;
}

/** The refresh browser can tunnel TLS to HoYoverse without exposing its TLS traffic to this proxy. */
export async function openChronicleProxy() {
  const sockets = new Set<Duplex>();
  function track(socket: Duplex) {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  }

  const server = createServer((_request, response) => {
    response.writeHead(403).end();
  });
  server.on("connection", track);
  server.on("connect", (request, client, firstBytes) => {
    // The browser may reset any tunnel, including one refused below. Without a
    // handler that would end the whole refresh.
    client.on("error", () => client.destroy());
    const host = tunnelHost(request.url);
    if (!host) {
      client.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }

    const upstream = connect({ host, port: 443 });
    track(upstream);
    client.once("close", () => upstream.destroy());
    upstream.setTimeout(15_000, () => upstream.destroy());
    upstream.on("error", () => client.destroy());
    upstream.once("close", () => client.destroy());
    upstream.once("connect", () => {
      upstream.setTimeout(0);
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (firstBytes.length) upstream.write(firstBytes);
      client.pipe(upstream).pipe(client);
    });
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Could not start the refresh proxy.");

  return {
    url: `http://127.0.0.1:${address.port}`,
    async close() {
      const closed = new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      for (const socket of sockets) socket.destroy();
      await closed;
    },
  };
}
