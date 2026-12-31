import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HTTP_LOAD_ATTEMPTS,
  fetchJsonWithHttpRetry,
  fetchWithHttpRetry,
} from "./httpRetry";

const ENEMIES = "data/enemies.json";

function failureResponse(status: number, values?: Headers): Response {
  return { ok: false, status, headers: values } as unknown as Response;
}

function okJson(body: object): Response {
  return {
    ok: true,
    status: 200,
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => body,
  } as unknown as Response;
}

function settled(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => "ok" as const,
    (err: unknown) => err,
  );
}

describe("httpRetry", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("retries a 503 then parses JSON on success", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    let calls = 0;
    const fetchMock = vi.fn(async (input: string) => {
      calls += 1;
      if (calls === 1) return failureResponse(503);
      expect(String(input)).toMatch(/_retry=/);
      return okJson({ ok: true });
    });
    vi.stubGlobal("fetch", fetchMock);

    const loaded = fetchJsonWithHttpRetry(`${ENEMIES}`);
    await vi.runAllTimersAsync();
    expect(await loaded).toEqual({ ok: true });
    expect(calls).toBe(2);
  });

  it("aborts a stalled fetch and retries until attempts exhaust", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_url: string, init?: { signal?: AbortSignal }) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = settled(fetchWithHttpRetry(ENEMIES));
    await vi.runAllTimersAsync();
    expect(String(await result)).toMatch(/Timed out loading|Failed to load/);
    expect(fetchMock.mock.calls.length).toBe(HTTP_LOAD_ATTEMPTS);
  });

  it("stops at the first 404", async () => {
    const fetchMock = vi.fn(async () => failureResponse(404));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchWithHttpRetry(ENEMIES)).rejects.toThrow(/404/);
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
