/** A dropped request, a 429 or an edge 5xx gets two more tries before giving up. */
export const HTTP_LOAD_ATTEMPTS = 3;
export const HTTP_LOAD_RETRY_MS = 250;
/** Random spread added to the fallback wait so many clients do not retry together. */
export const HTTP_LOAD_RETRY_JITTER_MS = 150;
/** Longest Retry-After wait; a header asking for minutes must not hold the boot path. */
export const HTTP_LOAD_MAX_RETRY_AFTER_MS = 10_000;
/**
 * A request that never answers must not hang a load for the session. Each
 * attempt is aborted at this age and retried.
 */
export const HTTP_LOAD_STALL_MS = 15_000;

/** 4xx other than 429 means the resource is really missing or blocked, so stop. */
export function isRetryableHttpStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

export function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The Retry-After header value, or null when the response has no headers. */
function retryAfterHeader(res: Response): string | null {
  const headers = res.headers as Headers | undefined;
  return headers ? headers.get("retry-after") : null;
}

/** Parse a Retry-After value (delay-seconds or HTTP-date) into milliseconds. */
export function parseRetryAfterMs(
  value: string | null,
  now: number,
): number | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const at = Date.parse(trimmed);
  if (Number.isNaN(at)) return null;
  return Math.max(0, at - now);
}

/**
 * Wait before the next attempt: the server's Retry-After when it sends one
 * (capped), else a growing backoff with random jitter.
 */
export function httpRetryDelayMs(attempt: number, res?: Response): number {
  if (res) {
    const retryAfter = parseRetryAfterMs(retryAfterHeader(res), Date.now());
    if (retryAfter !== null) {
      return Math.min(retryAfter, HTTP_LOAD_MAX_RETRY_AFTER_MS);
    }
  }
  return (
    HTTP_LOAD_RETRY_MS * attempt +
    Math.floor(Math.random() * HTTP_LOAD_RETRY_JITTER_MS)
  );
}

/** Extra cache-busting query on loader retries (distinct from the build id). */
export function bustUrlForRetry(url: string, attempt: number): string {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}_retry=${attempt}&_t=${Date.now()}`;
}

type FetchAttemptResult =
  | { ok: true; response: Response }
  | { ok: false; failure: Error; retryable: boolean; delayMs: number };

function fetchAttemptFailure(
  sourceUrl: string,
  err: unknown,
  aborted: boolean,
): Error {
  if (aborted) return new Error(`Timed out loading ${sourceUrl}`);
  if (err instanceof Error) return err;
  return new Error(`Failed to load ${sourceUrl}`);
}

function fetchHttpFailure(
  sourceUrl: string,
  res: Response,
  attempt: number,
): FetchAttemptResult {
  const retryable = isRetryableHttpStatus(res.status);
  return {
    ok: false,
    failure: new Error(`Failed to load ${sourceUrl}: ${res.status}`),
    retryable,
    delayMs: retryable ? httpRetryDelayMs(attempt, res) : 0,
  };
}

async function fetchOnceWithStallTimeout(
  url: string,
  init: RequestInit,
  sourceUrl: string,
  attempt: number,
): Promise<FetchAttemptResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HTTP_LOAD_STALL_MS);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (res.ok) return { ok: true, response: res };
    return fetchHttpFailure(sourceUrl, res, attempt);
  } catch (err) {
    return {
      ok: false,
      failure: fetchAttemptFailure(sourceUrl, err, controller.signal.aborted),
      retryable: true,
      delayMs: httpRetryDelayMs(attempt),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWithHttpRetry(
  url: string,
  init: RequestInit = {},
): Promise<Response> {
  let failure = new Error(`Failed to load ${url}`);
  let delayMs = 0;
  for (let attempt = 1; attempt <= HTTP_LOAD_ATTEMPTS; attempt += 1) {
    if (attempt > 1) await waitMs(delayMs);
    const requestUrl = attempt > 1 ? bustUrlForRetry(url, attempt - 1) : url;
    const outcome = await fetchOnceWithStallTimeout(
      requestUrl,
      init,
      url,
      attempt,
    );
    if (outcome.ok) return outcome.response;
    failure = outcome.failure;
    if (!outcome.retryable) break;
    delayMs = outcome.delayMs;
  }
  throw failure;
}

export async function fetchJsonWithHttpRetry<T>(url: string): Promise<T> {
  const res = await fetchWithHttpRetry(url);
  return (await res.json()) as T;
}
