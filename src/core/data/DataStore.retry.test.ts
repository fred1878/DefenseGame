import { afterEach, describe, expect, it, vi } from "vitest";
import { DataStore } from "./DataStore";

const ENEMIES = "data/enemies.json";

function headers(values: Record<string, string> = {}): Headers {
  return new Headers(values);
}

function failureResponse(status: number, values?: Headers): Response {
  return { ok: false, status, headers: values } as unknown as Response;
}

/** Resolve to the error so a test can assert it after the timers run. */
function settled(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => "ok" as const,
    (err: unknown) => err,
  );
}

function enemiesCalls(fetchMock: ReturnType<typeof vi.fn>): number {
  return (fetchMock.mock.calls as unknown[][]).filter((call) => {
    const raw = String(call[0]);
    const path = raw.split("?")[0] ?? raw;
    return path.endsWith(ENEMIES);
  }).length;
}

/** Boot's JSON load: retry a 429 / 5xx or a dropped request, give up on a 4xx. */
describe("DataStore config fetch retries", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("does not leak fake timers or a stubbed fetch into the next file", () => {
    expect(vi.isFakeTimers()).toBe(false);
  });

  it("tries a 503 three times with jittered backoff, then rejects", async () => {
    vi.useFakeTimers();
    // Jitter is floor(0.5 * 150) = 75 ms, so the waits are 325 ms and 575 ms.
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const fetchMock = vi.fn(async () => failureResponse(503));
    vi.stubGlobal("fetch", fetchMock);

    const result = settled(new DataStore().loadDefenseData());
    await vi.advanceTimersByTimeAsync(0);
    expect(enemiesCalls(fetchMock)).toBe(1);

    await vi.advanceTimersByTimeAsync(324);
    expect(enemiesCalls(fetchMock)).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(enemiesCalls(fetchMock)).toBe(2);

    await vi.advanceTimersByTimeAsync(574);
    expect(enemiesCalls(fetchMock)).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(enemiesCalls(fetchMock)).toBe(3);

    const err = await result;
    expect(String(err)).toMatch(/Failed to load .*: 503/);
  });

  it("backs off when the response has no Retry-After header", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0);
    const fetchMock = vi.fn(async () => failureResponse(503, headers()));
    vi.stubGlobal("fetch", fetchMock);

    const result = settled(new DataStore().loadDefenseData());
    await vi.advanceTimersByTimeAsync(0);
    expect(enemiesCalls(fetchMock)).toBe(1);

    // Random 0 gives the bare backoff: 250 ms before the second attempt.
    await vi.advanceTimersByTimeAsync(249);
    expect(enemiesCalls(fetchMock)).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(enemiesCalls(fetchMock)).toBe(2);

    await vi.runAllTimersAsync();
    expect(String(await result)).toMatch(/Failed to load .*: 503/);
  });

  it("adds at most the jitter spread to the fallback wait", async () => {
    vi.useFakeTimers();
    // 0.999 * 150 floors to 149 ms, so the first wait is 399 ms, not 400.
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    const fetchMock = vi.fn(async () => failureResponse(500));
    vi.stubGlobal("fetch", fetchMock);

    const result = settled(new DataStore().loadDefenseData());
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(398);
    expect(enemiesCalls(fetchMock)).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(enemiesCalls(fetchMock)).toBe(2);

    await vi.runAllTimersAsync();
    expect(String(await result)).toMatch(/Failed to load .*: 500/);
  });

  it("honors a Retry-After delay in seconds", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const fetchMock = vi.fn(async () =>
      failureResponse(429, headers({ "Retry-After": "2" })),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = settled(new DataStore().loadDefenseData());
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(enemiesCalls(fetchMock)).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(enemiesCalls(fetchMock)).toBe(2);

    await vi.runAllTimersAsync();
    expect(String(await result)).toMatch(/Failed to load .*: 429/);
  });

  it("honors a Retry-After HTTP date", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const fetchMock = vi.fn(async () =>
      failureResponse(
        503,
        headers({ "Retry-After": "Thu, 01 Jan 2026 00:00:03 GMT" }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = settled(new DataStore().loadDefenseData());
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(2_999);
    expect(enemiesCalls(fetchMock)).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(enemiesCalls(fetchMock)).toBe(2);

    await vi.runAllTimersAsync();
    expect(String(await result)).toMatch(/Failed to load .*: 503/);
  });

  it("caps a long Retry-After so Boot does not wait for minutes", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () =>
      failureResponse(503, headers({ "Retry-After": "120" })),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = settled(new DataStore().loadDefenseData());
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(9_999);
    expect(enemiesCalls(fetchMock)).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(enemiesCalls(fetchMock)).toBe(2);

    await vi.runAllTimersAsync();
    expect(String(await result)).toMatch(/Failed to load .*: 503/);
  });

  it("treats a Retry-After date in the past as no wait", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const fetchMock = vi.fn(async () =>
      failureResponse(
        503,
        headers({ "Retry-After": "Wed, 31 Dec 2025 23:59:59 GMT" }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = settled(new DataStore().loadDefenseData());
    // A zero wait retries at once, so the next attempt needs no time advance.
    await vi.advanceTimersByTimeAsync(0);
    expect(enemiesCalls(fetchMock)).toBeGreaterThan(1);

    await vi.runAllTimersAsync();
    expect(String(await result)).toMatch(/Failed to load .*: 503/);
  });

  it("falls back to jittered backoff for an invalid Retry-After", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const fetchMock = vi.fn(async () =>
      failureResponse(503, headers({ "Retry-After": "soon" })),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = settled(new DataStore().loadDefenseData());
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(324);
    expect(enemiesCalls(fetchMock)).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(enemiesCalls(fetchMock)).toBe(2);

    await vi.runAllTimersAsync();
    expect(String(await result)).toMatch(/Failed to load .*: 503/);
  });

  it("stops at the first 404 instead of retrying", async () => {
    const fetchMock = vi.fn(async () => failureResponse(404));
    vi.stubGlobal("fetch", fetchMock);

    await expect(new DataStore().loadDefenseData()).rejects.toThrow(
      /Failed to load .*: 404/,
    );
    const urls = (fetchMock.mock.calls as unknown[][]).map((call) =>
      String(call[0]),
    );
    expect(urls.filter((url) => url.endsWith(ENEMIES))).toHaveLength(1);
  });

  it("retries a dropped request and reports a front-end error", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const fetchMock = vi.fn(async () => {
      throw "offline";
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = settled(new DataStore().loadDefenseData());
    await vi.runAllTimersAsync();
    expect(String(await result)).toMatch(/Failed to load .*data\//);
    expect(enemiesCalls(fetchMock)).toBe(3);
  });

  it("keeps an Error thrown by fetch as the failure", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => {
      throw new Error("network down");
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = settled(new DataStore().loadDefenseData());
    await vi.runAllTimersAsync();
    expect(String(await result)).toContain("network down");
    expect(enemiesCalls(fetchMock)).toBe(3);
  });
});
