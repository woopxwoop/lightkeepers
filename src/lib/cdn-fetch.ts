/** Bounded CDN / remote fetches — no project-wide convention existed; 10s is the shared default. */
export const CDN_FETCH_TIMEOUT_MS = 10_000;

/**
 * Wrap a `fetch` so every call — headers and body — aborts after `timeoutMs`,
 * while still honouring any signal the caller passes. Use it where a client
 * library takes a custom fetch (e.g. Supabase's `global.fetch`): a request that
 * never settles would otherwise hold every caller coalesced behind it —
 * `LRUCache.getOrSet` shares one in-flight promise per key.
 *
 * The deadline rejects with an `AbortError` (message names the deadline), not
 * a `TimeoutError`: retrying clients treat AbortError as final, while a
 * TimeoutError from a signal they didn't create looks like a network failure.
 * postgrest-js would re-send a stalled GET 3 more times (+1/2/4 s backoff),
 * turning a 20 s ceiling into ~87 s.
 */
export function withDeadline(
  fetchImpl: typeof fetch,
  timeoutMs: number,
): typeof fetch {
  return (input, init) => {
    const deadline = new AbortController();
    const timer = setTimeout(
      () =>
        deadline.abort(
          new DOMException(
            `Request exceeded its ${timeoutMs} ms deadline`,
            "AbortError",
          ),
        ),
      timeoutMs,
    );
    // Stays armed after the headers arrive so a stalled body is bounded too;
    // aborting a finished request is a no-op. Don't hold the process open.
    (timer as { unref?: () => void }).unref?.();
    const signal = init?.signal
      ? AbortSignal.any([init.signal, deadline.signal])
      : deadline.signal;
    return fetchImpl(input, { ...init, signal });
  };
}

/** Extra attempts after the first for a transient CDN failure. */
export const CDN_FETCH_RETRIES = 2;
const CDN_RETRY_BASE_DELAY_MS = 200;

/**
 * Gateway-side failures worth a second try: R2 behind Cloudflare intermittently
 * answers uncached objects with its own 500 "Internal Error" page, plus the
 * usual 502/503/504 and Cloudflare's 520–524 origin errors. 501 is a real
 * "not supported" and stays final.
 */
const RETRYABLE_STATUS = new Set([500, 502, 503, 504, 520, 521, 522, 523, 524]);

export type FetchRetryOptions = {
  /** Extra attempts after the first; 0 turns retrying off. */
  retries?: number;
  /** Backoff base: attempt n waits base × 2^(n-1), plus up to half that again as jitter. */
  retryDelayMs?: number;
};

function isIdempotent(init?: RequestInit): boolean {
  const method = (init?.method ?? "GET").toUpperCase();
  return method === "GET" || method === "HEAD";
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * One bounded attempt. The timeout covers headers only (as before); the
 * caller's own signal, if any, is honoured alongside it.
 */
async function attemptFetch(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const signal = init?.signal
    ? AbortSignal.any([init.signal, controller.signal])
    : controller.signal;
  try {
    return await fetch(input, { ...init, signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Bounded fetch for CDN / remote JSON and images. GET and HEAD retry a
 * transient failure (a retryable 5xx, or a network error before any response)
 * up to `retries` more times with short backoff, so one flaky edge response
 * doesn't become a 503 for a page with nothing cached yet.
 *
 * Never retried: other statuses (404 stays a definitive miss), non-idempotent
 * methods, the per-attempt timeout (a stalled CDN would otherwise triple a
 * 10 s wait), and a caller abort.
 */
export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init?: RequestInit,
  timeoutMs = CDN_FETCH_TIMEOUT_MS,
  {
    retries = CDN_FETCH_RETRIES,
    retryDelayMs = CDN_RETRY_BASE_DELAY_MS,
  }: FetchRetryOptions = {},
): Promise<Response> {
  const maxAttempts = isIdempotent(init) ? 1 + Math.max(0, retries) : 1;

  for (let attempt = 1; ; attempt++) {
    const last = attempt >= maxAttempts;
    let reason: string;
    try {
      const res = await attemptFetch(input, init, timeoutMs);
      if (last || !RETRYABLE_STATUS.has(res.status)) return res;
      // Release the discarded error page before trying again.
      void res.body?.cancel().catch(() => {});
      reason = `HTTP ${res.status}`;
    } catch (err) {
      // Timeouts and caller aborts surface as AbortError; only a plain
      // network failure (fetch's TypeError) is worth repeating.
      if (last || !(err instanceof TypeError) || init?.signal?.aborted) {
        throw err;
      }
      reason = err.message;
    }

    console.warn(
      `[cdn-fetch] ${reason} for ${String(input)}; retry ${attempt}/${maxAttempts - 1}`,
    );
    const backoff = retryDelayMs * 2 ** (attempt - 1);
    await sleep(backoff + Math.random() * backoff * 0.5);
  }
}
