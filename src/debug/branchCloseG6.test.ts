// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  describeRequest,
  installFetchTracking,
  installXhrTracking,
  NETWORK_DEBUG_OVERLAY_ID,
} from "./networkDebug";
import { networkDebugEnabledFromSearch } from "./networkDebugFlag";
import {
  MAX_TRACKED_REQUESTS,
  NetworkRequestTracker,
  type NetworkRequest,
} from "./networkDebugTracker";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

function streamResponse(
  chunks: Uint8Array[],
  init: ResponseInit = {},
): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  return new Response(stream, init);
}

function fakeXhr() {
  class FakeXhr extends EventTarget {
    status = 0;
    readyState = 0;
    response: unknown = null;
    sent = false;
    headers: Record<string, string> = {};
    open(..._args: unknown[]): void {}
    send(): void {
      this.sent = true;
    }
    getResponseHeader(name: string): string | null {
      return this.headers[name] ?? null;
    }
  }
  const tracker = new NetworkRequestTracker(() => 0);
  installXhrTracking(tracker, FakeXhr as unknown as typeof XMLHttpRequest);
  return { tracker, xhr: new FakeXhr() };
}

function fakeDocument(hasBody: boolean) {
  const head = document.createElement("div");
  const holder: { body: HTMLElement | null } = {
    body: hasBody ? document.createElement("div") : null,
  };
  let ready: (() => void) | undefined;
  const doc = {
    get body() {
      return holder.body;
    },
    head,
    baseURI: "http://localhost/",
    createElement: (tag: string) => document.createElement(tag),
    getElementById: () => null,
    addEventListener: (event: string, listener: () => void) => {
      if (event === "DOMContentLoaded") ready = listener;
    },
  } as unknown as Document;
  return {
    doc,
    holder,
    fireReady: () => ready?.(),
  };
}

describe("networkDebug fallback branches", () => {
  it("labels a failed request without an error and a null fraction", () => {
    const failed: NetworkRequest = {
      id: 1,
      kind: "fetch",
      method: "GET",
      url: "/missing.json",
      startedAt: 0,
      loaded: 0,
      total: null,
      status: "failed",
      httpStatus: null,
      endedAt: 10,
      error: null,
    };
    expect(describeRequest(failed, 50).detail).toBe("failed · 10 ms");

    let totalReads = 0;
    const loading = {
      id: 2,
      kind: "fetch",
      method: "GET",
      url: "/partial.bin",
      startedAt: 0,
      loaded: 5,
      get total() {
        totalReads++;
        return totalReads === 1 ? null : 100;
      },
      status: "loading",
      httpStatus: 200,
      endedAt: null,
      error: null,
    } as NetworkRequest;
    expect(describeRequest(loading, 5)).toMatchObject({
      detail: "0% · 5 B/100 B · 5 ms",
      fraction: null,
    });
  });

  it("falls back to GET and ignores an invalid content length", async () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const response = {
      status: 204,
      ok: true,
      headers: new Headers({ "content-length": "not-a-number" }),
      body: null,
    } as unknown as Response;
    const target = {
      fetch: vi.fn(async () => response) as unknown as typeof fetch,
    };
    installFetchTracking(tracker, target);

    await (target.fetch as unknown as (input: unknown) => Promise<Response>)({
      url: "/plain.json",
    });

    expect(tracker.snapshot()[0]).toMatchObject({
      method: "GET",
      url: "/plain.json",
      total: null,
      status: "done",
    });
  });

  it("labels non-Error, abort and empty-message failures", async () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const abort = new Error("stop");
    abort.name = "AbortError";
    const empty = new Error("");
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce("plain")
      .mockRejectedValueOnce(abort)
      .mockRejectedValueOnce(empty);
    const target = { fetch: fetchMock as unknown as typeof fetch };
    installFetchTracking(tracker, target);

    await expect(target.fetch("/plain")).rejects.toBe("plain");
    await expect(target.fetch("/abort")).rejects.toBe(abort);
    await expect(target.fetch("/empty")).rejects.toBe(empty);

    expect(tracker.snapshot().map((req) => req.error)).toEqual([
      "network error",
      "aborted",
      "network error",
    ]);
  });

  it("fails a streamed HTTP error and checks the loaded request by id", async () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const target = {
      fetch: (async () =>
        streamResponse([new Uint8Array(4)], {
          status: 404,
        })) as unknown as typeof fetch,
    };
    installFetchTracking(tracker, target);

    // An earlier row makes currentLoaded walk past a different id first.
    tracker.start("xhr", "GET", "/other.bin");
    const response = await target.fetch("/missing.bin");
    await response.arrayBuffer();

    expect(
      tracker.snapshot().find((req) => req.url === "/missing.bin"),
    ).toMatchObject({
      status: "failed",
      error: "HTTP 404",
      loaded: 4,
    });
  });

  it("settles a response whose body cannot be streamed", async () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const broken = (status: number) =>
      ({
        status,
        ok: status >= 200 && status < 300,
        headers: new Headers(),
        get body(): ReadableStream<Uint8Array> {
          throw new Error("streaming unsupported");
        },
      }) as unknown as Response;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(broken(200))
      .mockResolvedValueOnce(broken(503));
    const target = { fetch: fetchMock as unknown as typeof fetch };
    installFetchTracking(tracker, target);

    await target.fetch("/ok");
    await target.fetch("/bad");

    expect(tracker.snapshot().map((req) => [req.status, req.error])).toEqual([
      ["done", null],
      ["failed", "HTTP 503"],
    ]);
  });
});

describe("networkDebug XHR branches", () => {
  it("ignores other ready states and non-computable progress", () => {
    const { tracker, xhr } = fakeXhr();
    xhr.open("GET", "/a.png");
    xhr.send();

    xhr.readyState = 3;
    xhr.dispatchEvent(new Event("readystatechange"));
    expect(tracker.snapshot()[0]?.httpStatus).toBeNull();

    const progress = new Event("progress") as ProgressEvent;
    Object.defineProperties(progress, {
      loaded: { value: 4 },
      total: { value: 0 },
      lengthComputable: { value: false },
    });
    xhr.dispatchEvent(progress);
    expect(tracker.snapshot()[0]).toMatchObject({ loaded: 4, total: null });
  });

  it("reads content length only when it is usable", () => {
    const totalFor = (headers: Record<string, string>): number | null => {
      const { tracker, xhr } = fakeXhr();
      xhr.open("GET", "/a.png");
      xhr.headers = headers;
      xhr.send();
      xhr.readyState = 2;
      xhr.dispatchEvent(new Event("readystatechange"));
      return tracker.snapshot()[0]?.total ?? null;
    };

    expect(
      totalFor({ "content-encoding": "gzip", "content-length": "1000" }),
    ).toBeNull();
    expect(
      totalFor({ "content-encoding": "identity", "content-length": "1000" }),
    ).toBe(1000);
    expect(totalFor({})).toBeNull();
    expect(totalFor({ "content-length": "0" })).toBeNull();
    expect(totalFor({ "content-length": "not-a-number" })).toBeNull();
  });

  it("reads Blob and string response sizes on load", () => {
    const loadedFor = (response: unknown): number | undefined => {
      const { tracker, xhr } = fakeXhr();
      xhr.open("GET", "/a.png");
      xhr.send();
      xhr.status = 200;
      xhr.response = response;
      xhr.dispatchEvent(new Event("load"));
      return tracker.snapshot()[0]?.loaded;
    };

    expect(loadedFor(new Blob([new Uint8Array(5)]))).toBe(5);
    expect(loadedFor("hello")).toBe(5);
  });
});

describe("networkDebug install branches", () => {
  it("installs without an XMLHttpRequest constructor", async () => {
    vi.useFakeTimers();
    vi.resetModules();
    const { installNetworkDebug } = await import("./networkDebug");
    const { doc, holder } = fakeDocument(true);
    const win = {
      fetch: vi.fn(async () => new Response(null)),
      XMLHttpRequest: undefined,
      document: doc,
    } as unknown as Window & typeof globalThis;

    const tracker = installNetworkDebug(win);

    expect(tracker).not.toBeNull();
    expect(holder.body?.firstElementChild?.id).toBe(NETWORK_DEBUG_OVERLAY_ID);
  });

  it("waits for the body before mounting the overlay", async () => {
    vi.useFakeTimers();
    vi.resetModules();
    const { installNetworkDebug } = await import("./networkDebug");
    const { doc, holder, fireReady } = fakeDocument(false);
    const win = {
      fetch: vi.fn(async () => new Response(null)),
      XMLHttpRequest: undefined,
      document: doc,
    } as unknown as Window & typeof globalThis;

    installNetworkDebug(win);
    expect(holder.body).toBeNull();

    holder.body = document.createElement("div");
    fireReady();

    expect(holder.body.firstElementChild?.id).toBe(NETWORK_DEBUG_OVERLAY_ID);
  });
});

describe("networkDebugTracker fallback branches", () => {
  it("fills the total from loaded bytes when the server sent no length", () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const id = tracker.start("xhr", "GET", "/unknown.bin");
    tracker.progress(id, 123, null);
    tracker.done(id, 200);

    expect(tracker.snapshot()[0]).toMatchObject({
      total: 123,
      loaded: 123,
      status: "done",
    });
  });

  it("keeps trimming while every tracked request is still loading", () => {
    const tracker = new NetworkRequestTracker(() => 0);
    for (let i = 0; i < MAX_TRACKED_REQUESTS + 2; i++) {
      tracker.start("xhr", "GET", `/f${i}.png`);
    }

    expect(tracker.snapshot()).toHaveLength(MAX_TRACKED_REQUESTS + 2);
  });
});

describe("networkDebugFlag fallback", () => {
  it("treats a present flag with no value as on", () => {
    class MissingValueParams extends URLSearchParams {
      override has(_name: string): boolean {
        return true;
      }
      override get(_name: string): string | null {
        return null;
      }
    }
    vi.stubGlobal("URLSearchParams", MissingValueParams);

    expect(networkDebugEnabledFromSearch("?netdebug")).toBe(true);
  });
});
