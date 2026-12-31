// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  describeRequest,
  formatBytes,
  formatElapsed,
  installFetchTracking,
  installNetworkDebug,
  installXhrTracking,
  mountNetworkOverlay,
  NETWORK_DEBUG_OVERLAY_ID,
  progressFraction,
  renderNetworkOverlay,
  resetNetworkDebugForTests,
  shortRequestName,
} from "./networkDebug";
import { networkDebugEnabledFromSearch } from "./networkDebugFlag";
import { NetworkRequestTracker } from "./networkDebugTracker";

afterEach(() => {
  vi.unstubAllGlobals();
  resetNetworkDebugForTests();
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

describe("networkDebugEnabledFromSearch", () => {
  it("is on for netdebug=1, bare netdebug, true and on", () => {
    expect(networkDebugEnabledFromSearch("?netdebug=1")).toBe(true);
    expect(networkDebugEnabledFromSearch("?e2e=1&netdebug")).toBe(true);
    expect(networkDebugEnabledFromSearch("?netdebug=true")).toBe(true);
    expect(networkDebugEnabledFromSearch("?netdebug=ON")).toBe(true);
  });

  it("is off without the flag or with a falsy value", () => {
    expect(networkDebugEnabledFromSearch("")).toBe(false);
    expect(networkDebugEnabledFromSearch("?e2e=1")).toBe(false);
    expect(networkDebugEnabledFromSearch("?netdebug=0")).toBe(false);
    expect(networkDebugEnabledFromSearch("?netdebug=false")).toBe(false);
  });
});

describe("formatting", () => {
  it("shortens URLs to their file name", () => {
    expect(
      shortRequestName("https://x.test/DefenseGame/assets/orc.png?v=1"),
    ).toBe("assets/orc.png?v=1");
    expect(
      shortRequestName("/data/items.json?cb=123456789012345678", "http://x/"),
    ).toBe("data/items.json");
    expect(shortRequestName("/")).toBe("/");
    expect(shortRequestName("http://[bad")).toBe("http://[bad");
  });

  it("formats bytes and elapsed time", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2 kB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
    expect(formatElapsed(250)).toBe("250 ms");
    expect(formatElapsed(1500)).toBe("1.5 s");
  });

  it("describes progress, unknown totals, completion and failure", () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const id = tracker.start("xhr", "GET", "/a/orc.png");
    let req = tracker.snapshot()[0]!;
    expect(describeRequest(req, 400)).toMatchObject({
      name: "a/orc.png",
      detail: "waiting · 400 ms",
      fraction: null,
    });
    tracker.progress(id, 100, null);
    req = tracker.snapshot()[0]!;
    expect(describeRequest(req, 0).detail).toBe("100 B · 0 ms");
    tracker.progress(id, 512, 1024);
    req = tracker.snapshot()[0]!;
    expect(describeRequest(req, 0)).toMatchObject({
      detail: "50% · 512 B/1 kB · 0 ms",
      fraction: 0.5,
    });
    tracker.done(id, 200);
    req = tracker.snapshot()[0]!;
    expect(describeRequest(req, 0).detail).toBe("done · 512 B · 0 ms");
    expect(progressFraction(req)).toBe(1);

    const bad = tracker.start("fetch", "GET", "/missing.json");
    tracker.fail(bad, "network error");
    const failed = tracker.snapshot().find((r) => r.id === bad)!;
    expect(describeRequest(failed, 0)).toMatchObject({
      state: "failed",
      detail: "network error · 0 ms",
    });
  });
});

describe("fetch tracking", () => {
  it("tracks a fetch and counts body bytes as they are read", async () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const body = [new Uint8Array(300), new Uint8Array(212)];
    const target = {
      fetch: vi.fn(async () =>
        streamResponse(body, { headers: { "content-length": "512" } }),
      ) as unknown as typeof fetch,
    };
    installFetchTracking(tracker, target);

    const res = await target.fetch("/data/items.json");
    expect(tracker.snapshot()[0]).toMatchObject({
      kind: "fetch",
      status: "loading",
      total: 512,
      httpStatus: 200,
    });
    const text = await res.arrayBuffer();
    expect(text.byteLength).toBe(512);
    expect(tracker.snapshot()[0]).toMatchObject({
      status: "done",
      loaded: 512,
    });
  });

  it("ignores content-length for compressed bodies", async () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const target = {
      fetch: (async () =>
        streamResponse([new Uint8Array(10)], {
          headers: { "content-length": "4", "content-encoding": "gzip" },
        })) as unknown as typeof fetch,
    };
    installFetchTracking(tracker, target);
    await target.fetch(new URL("http://x.test/a.json"));
    expect(tracker.snapshot()[0]?.total).toBeNull();
  });

  it("marks HTTP errors and network errors as failed", async () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const target = {
      fetch: vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 404 }))
        .mockRejectedValueOnce(new TypeError("Failed to fetch")),
    };
    installFetchTracking(tracker, target as unknown as { fetch: typeof fetch });
    const res = await target.fetch(new Request("http://x.test/missing.json"));
    expect(res.status).toBe(404);
    await expect(target.fetch("/down.json")).rejects.toThrow("Failed to fetch");
    const statuses = tracker.snapshot().map((r) => [r.status, r.error]);
    expect(statuses).toContainEqual(["failed", "HTTP 404"]);
    expect(statuses).toContainEqual(["failed", "Failed to fetch"]);
  });

  it("settles responses without a body straight away", async () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const target = {
      fetch: (async () =>
        new Response(null, { status: 204 })) as unknown as typeof fetch,
    };
    installFetchTracking(tracker, target);
    await target.fetch("/ping", { method: "head" });
    expect(tracker.snapshot()[0]).toMatchObject({
      method: "HEAD",
      status: "done",
    });
  });

  it("marks a failing body read as failed and reports the error", async () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const target = {
      fetch: (async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            pull(controller) {
              controller.error(new Error("stream broke"));
            },
          }),
        )) as unknown as typeof fetch,
    };
    installFetchTracking(tracker, target);
    const res = await target.fetch("/broken.json");
    await expect(res.arrayBuffer()).rejects.toThrow("stream broke");
    expect(tracker.snapshot()[0]).toMatchObject({
      status: "failed",
      error: "stream broke",
    });
  });

  it("marks a cancelled body as aborted", async () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const target = {
      fetch: (async () =>
        streamResponse([new Uint8Array(4)])) as unknown as typeof fetch,
    };
    installFetchTracking(tracker, target);
    const res = await target.fetch("/cancelled.json");
    await res.body!.cancel();
    expect(tracker.snapshot()[0]).toMatchObject({
      status: "failed",
      error: "aborted",
    });
  });

  it("counts body bytes from zero when the tracker has no snapshot row", async () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const progress = vi.spyOn(tracker, "progress");
    vi.spyOn(tracker, "snapshot").mockReturnValue([]);
    const target = {
      fetch: (async () =>
        streamResponse([new Uint8Array(7)])) as unknown as typeof fetch,
    };
    installFetchTracking(tracker, target);
    const res = await target.fetch("/unlisted.json");
    await res.arrayBuffer();
    expect(progress).toHaveBeenCalledWith(expect.any(Number), 7, null);
  });
});

describe("XHR tracking", () => {
  class FakeXhr extends EventTarget {
    static instances: FakeXhr[] = [];
    status = 0;
    readyState = 0;
    response: unknown = null;
    opened: unknown[] = [];
    sent = false;
    headers: Record<string, string> = {};
    open(...args: unknown[]): void {
      this.opened = args;
    }
    send(): void {
      this.sent = true;
    }
    getResponseHeader(name: string): string | null {
      return this.headers[name] ?? null;
    }
  }

  function setup() {
    const tracker = new NetworkRequestTracker(() => 0);
    installXhrTracking(tracker, FakeXhr as unknown as typeof XMLHttpRequest);
    const xhr = new FakeXhr();
    return { tracker, xhr };
  }

  it("tracks progress events and completion", () => {
    const { tracker, xhr } = setup();
    xhr.open("GET", "/assets/orc.png", true);
    xhr.headers["content-length"] = "1000";
    xhr.send();
    expect(xhr.sent).toBe(true);
    expect(tracker.snapshot()[0]).toMatchObject({
      kind: "xhr",
      url: "/assets/orc.png",
      status: "loading",
    });
    xhr.status = 200;
    xhr.readyState = 2;
    xhr.dispatchEvent(new Event("readystatechange"));
    expect(tracker.snapshot()[0]).toMatchObject({ total: 1000 });

    const progress = new Event("progress") as ProgressEvent;
    Object.defineProperties(progress, {
      loaded: { value: 250 },
      total: { value: 1000 },
      lengthComputable: { value: true },
    });
    xhr.dispatchEvent(progress);
    expect(tracker.snapshot()[0]).toMatchObject({ loaded: 250, total: 1000 });

    xhr.response = new ArrayBuffer(1000);
    xhr.dispatchEvent(new Event("load"));
    expect(tracker.snapshot()[0]).toMatchObject({
      status: "done",
      loaded: 1000,
    });
  });

  it("records failures, timeouts, aborts and HTTP errors", () => {
    const tracker = new NetworkRequestTracker(() => 0);
    installXhrTracking(tracker, FakeXhr as unknown as typeof XMLHttpRequest);
    const cases: [string, string][] = [
      ["error", "network error"],
      ["timeout", "timeout"],
      ["abort", "aborted"],
    ];
    for (const [event] of cases) {
      const xhr = new FakeXhr();
      xhr.open("GET", `/${event}.png`);
      xhr.send();
      xhr.dispatchEvent(new Event(event));
    }
    const http = new FakeXhr();
    http.open("GET", "/nope.png");
    http.send();
    http.status = 404;
    http.dispatchEvent(new Event("load"));

    // An XHR that was never opened is passed through untracked.
    new FakeXhr().send();

    const errors = tracker
      .snapshot()
      .map((r) => r.error)
      .sort();
    expect(errors).toEqual(["HTTP 404", "aborted", "network error", "timeout"]);
  });

  it("ignores content-length header access errors", () => {
    const { tracker, xhr } = setup();
    xhr.getResponseHeader = () => {
      throw new Error("denied");
    };
    xhr.open("GET", "/broken.png");
    xhr.send();
    xhr.status = 200;
    xhr.readyState = 2;
    expect(() =>
      xhr.dispatchEvent(new Event("readystatechange")),
    ).not.toThrow();
    expect(tracker.snapshot()[0]?.total).toBeNull();
  });
});

describe("overlay", () => {
  it("renders rows for in-flight, done and failed requests", () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const a = tracker.start("xhr", "GET", "/assets/orc.png");
    tracker.progress(a, 50, 100);
    const b = tracker.start("fetch", "GET", "/data/items.json");
    tracker.done(b, 200);
    const c = tracker.start("xhr", "GET", "/assets/bad.png");
    tracker.fail(c, "timeout");
    tracker.start("xhr", "GET", "/assets/unknown.bin");

    const root = document.createElement("div");
    renderNetworkOverlay(root, tracker.snapshot(), 0, document);
    const text = root.textContent ?? "";
    expect(text).toContain("2 in flight");
    expect(text).toContain("1 failed");
    expect(text).toContain("assets/orc.png");
    expect(text).toContain("50%");
    expect(text).toContain("[fetch] data/items.json");
    expect(text).toContain("timeout");
    expect(root.querySelectorAll(".nd-indet")).toHaveLength(1);

    renderNetworkOverlay(root, [], 0, document);
    expect(root.textContent).toContain("no requests");
  });

  it("caps the number of rows", () => {
    const tracker = new NetworkRequestTracker(() => 0);
    for (let i = 0; i < 20; i++) tracker.start("xhr", "GET", `/f${i}.png`);
    const root = document.createElement("div");
    renderNetworkOverlay(root, tracker.snapshot(), 0, document);
    expect(root.textContent).toContain("+6 more");
  });

  it("mounts once into the page", () => {
    const tracker = new NetworkRequestTracker(() => 0);
    const root = mountNetworkOverlay(tracker, document);
    expect(document.getElementById(NETWORK_DEBUG_OVERLAY_ID)).toBe(root);
    const again = mountNetworkOverlay(tracker, document);
    expect(
      document.querySelectorAll(`#${NETWORK_DEBUG_OVERLAY_ID}`),
    ).toHaveLength(1);
    tracker.start("xhr", "GET", "/x.png");
    expect(again.textContent).toContain("x.png");
  });

  it("installNetworkDebug patches fetch and XHR once", () => {
    const tracker = installNetworkDebug(window);
    expect(tracker).not.toBeNull();
    expect(document.getElementById(NETWORK_DEBUG_OVERLAY_ID)).not.toBeNull();
    expect(installNetworkDebug(window)).toBeNull();
  });
});
