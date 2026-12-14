import { describe, expect, it } from "vitest";
import {
  MAX_TRACKED_REQUESTS,
  NetworkRequestTracker,
  SETTLED_VISIBLE_MS,
} from "./networkDebugTracker";

function clock(start = 1_000) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

describe("NetworkRequestTracker", () => {
  it("tracks a request from start through progress to completion", () => {
    const c = clock();
    const tracker = new NetworkRequestTracker(c.now);
    const id = tracker.start("xhr", "get", "assets/a.png");
    let [req] = tracker.snapshot();
    expect(req).toMatchObject({
      id,
      kind: "xhr",
      method: "GET",
      url: "assets/a.png",
      status: "loading",
      loaded: 0,
      total: null,
    });

    tracker.progress(id, 50, 200);
    [req] = tracker.snapshot();
    expect(req).toMatchObject({ loaded: 50, total: 200, status: "loading" });

    // Loaded never goes backwards.
    tracker.progress(id, 20, null);
    expect(tracker.snapshot()[0]?.loaded).toBe(50);

    c.advance(300);
    tracker.done(id, 200);
    [req] = tracker.snapshot();
    expect(req).toMatchObject({ status: "done", endedAt: 1_300 });
  });

  it("records header status and total before the body arrives", () => {
    const tracker = new NetworkRequestTracker(clock().now);
    const id = tracker.start("fetch", "GET", "data/items.json");
    tracker.headers(id, 200, 4_096);
    expect(tracker.snapshot()[0]).toMatchObject({
      httpStatus: 200,
      total: 4_096,
      status: "loading",
    });
  });

  it("treats HTTP error responses as failures", () => {
    const tracker = new NetworkRequestTracker(clock().now);
    const a = tracker.start("fetch", "GET", "missing.json");
    tracker.done(a, 404);
    const b = tracker.start("xhr", "GET", "gone.png");
    tracker.headers(b, 500, null);
    tracker.done(b);
    const byId = new Map(tracker.snapshot().map((r) => [r.id, r]));
    expect(byId.get(a)).toMatchObject({ status: "failed", error: "HTTP 404" });
    expect(byId.get(b)).toMatchObject({ status: "failed", error: "HTTP 500" });
  });

  it("marks network failures and ignores later updates", () => {
    const tracker = new NetworkRequestTracker(clock().now);
    const id = tracker.start("xhr", "GET", "slow.png");
    tracker.fail(id, "timeout");
    tracker.progress(id, 10, 100);
    tracker.done(id, 200);
    expect(tracker.snapshot()[0]).toMatchObject({
      status: "failed",
      error: "timeout",
      loaded: 0,
    });
    // Unknown ids are ignored.
    tracker.progress(999, 1, 2);
    tracker.done(999);
    tracker.fail(999, "x");
    tracker.headers(999, 200, 1);
  });

  it("lists in-flight requests first and drops settled ones after a while", () => {
    const c = clock();
    const tracker = new NetworkRequestTracker(c.now);
    const first = tracker.start("xhr", "GET", "first.png");
    tracker.done(first, 200);
    c.advance(10);
    const second = tracker.start("xhr", "GET", "second.png");
    tracker.fail(second, "network error");
    const third = tracker.start("xhr", "GET", "third.png");

    expect(tracker.snapshot().map((r) => r.id)).toEqual([third, second, first]);

    c.advance(SETTLED_VISIBLE_MS + 1);
    expect(tracker.snapshot().map((r) => r.id)).toEqual([third]);
  });

  it("caps stored settled requests", () => {
    const tracker = new NetworkRequestTracker(clock().now);
    for (let i = 0; i < MAX_TRACKED_REQUESTS + 20; i++) {
      const id = tracker.start("xhr", "GET", `f${i}.png`);
      tracker.done(id, 200);
    }
    tracker.start("xhr", "GET", "live.png");
    expect(tracker.snapshot().length).toBeLessThanOrEqual(
      MAX_TRACKED_REQUESTS + 1,
    );
  });

  it("notifies subscribers until they unsubscribe", () => {
    const tracker = new NetworkRequestTracker(clock().now);
    let calls = 0;
    const off = tracker.subscribe(() => {
      calls++;
    });
    tracker.start("xhr", "GET", "a.png");
    expect(calls).toBe(1);
    off();
    tracker.start("xhr", "GET", "b.png");
    expect(calls).toBe(1);
    expect(tracker.nowMs()).toBe(1_000);
  });
});
