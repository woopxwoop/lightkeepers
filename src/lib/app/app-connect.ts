/**
 * Connecting the companion app through the browser (ADR-0037). The app opens
 * `/connect` with a port it listens on, a `state` it will recognise, and the
 * challenge its code is tied to. After Allow the browser returns to that port
 * on this computer. Also Settings' list of connected computers.
 */

export type ConnectRequest = {
  port: number;
  state: string;
  challenge: string;
  /** What the app calls this computer. */
  name: string;
};

export type ConnectedApp = {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
};

/** 32 bytes in base64url. */
const SECRET = /^[\w-]{43}$/;
export const MAX_APP_NAME_LENGTH = 40;

/** Undefined when the page wasn't opened by the app. */
export function connectRequest(
  params: Pick<URLSearchParams, "get">,
): ConnectRequest | undefined {
  const port = params.get("port") ?? "";
  const state = params.get("state") ?? "";
  const challenge = params.get("challenge") ?? "";
  if (!/^[1-9]\d{3,4}$/.test(port) || +port < 1024 || +port > 65535) return;
  if (!SECRET.test(state) || !SECRET.test(challenge)) return;
  const name = (params.get("name") ?? "").trim().slice(0, MAX_APP_NAME_LENGTH);
  return { port: +port, state, challenge, name: name || "My PC" };
}

/** The page at `path` again, for after signing in. */
export function connectPath(path: string, request: ConnectRequest): string {
  const query = new URLSearchParams({ ...request, port: `${request.port}` });
  return `${path}?${query}`;
}

/** Where the browser hands over the code, or says the player refused. */
export function appAddress(
  { port, state }: ConnectRequest,
  answer: { code: string } | { error: "denied" },
): string {
  // Always this computer, whatever the page was opened with.
  return `http://127.0.0.1:${port}/?${new URLSearchParams({ ...answer, state })}`;
}

async function send<T>(init?: RequestInit): Promise<T> {
  const res = await fetch("/api/sync/apps", {
    ...init,
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      message?: string;
    } | null;
    throw new ConnectError(res.status, body?.message ?? `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

export class ConnectError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** `account` is the one the page shows, so another one is never connected. */
export async function allowApp(
  account: string,
  name: string,
  { challenge }: ConnectRequest,
): Promise<string> {
  const body = JSON.stringify({ account, name, challenge });
  return (await send<{ code: string }>({ method: "POST", body })).code;
}

export async function loadConnectedApps(): Promise<ConnectedApp[]> {
  return (await send<{ apps: ConnectedApp[] }>()).apps;
}

export async function disconnectApp(
  account: string,
  id: string,
): Promise<void> {
  await send({ method: "DELETE", body: JSON.stringify({ account, id }) });
}

/** "Not used yet", or when a companion app last sent something. */
export function appKeyUse(
  info: Pick<ConnectedApp, "lastUsedAt">,
  locale?: string,
): string {
  if (!info.lastUsedAt) return "Not used yet";
  const time = new Date(info.lastUsedAt).toLocaleString(locale, {
    dateStyle: "medium",
    timeStyle: "medium",
  });
  return `Last used ${time}`;
}
