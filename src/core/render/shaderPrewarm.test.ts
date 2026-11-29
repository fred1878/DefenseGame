import { describe, expect, it, vi } from "vitest";
import { prewarmBatchShaders } from "./shaderPrewarm";

function fakeGame(max: number, compileFrames = 0) {
  const listeners = new Set<() => void>();
  const linked: number[] = [];
  let current = 0;
  let wait = 0;
  const quad = {
    maxTexturesPerBatch: max,
    finalizeTextureCount: vi.fn((n: number) => {
      if (n !== current) wait = compileFrames;
      current = n;
    }),
    programManager: {
      getCurrentProgramSuite: () => {
        if (wait > 0) {
          wait--;
          return null;
        }
        if (!linked.includes(current)) linked.push(current);
        return {};
      },
    },
  };
  const game = {
    renderer: { renderNodes: { getNode: () => quad } },
    events: {
      on: (_e: string, fn: () => void) => listeners.add(fn),
      off: (_e: string, fn: () => void) => listeners.delete(fn),
    },
  };
  const frame = () => {
    for (const fn of [...listeners]) fn();
  };
  return { game, quad, linked, listeners, frame };
}

describe("prewarmBatchShaders", () => {
  it("links one texture-count variant per frame, then unhooks", () => {
    const t = fakeGame(3);
    prewarmBatchShaders(t.game);
    t.frame();
    expect(t.linked).toEqual([1]);
    t.frame();
    t.frame();
    expect(t.linked).toEqual([1, 2, 3]);
    expect(t.listeners.size).toBe(0);
  });

  it("waits for a parallel compile before the next variant", () => {
    const t = fakeGame(2, 2);
    prewarmBatchShaders(t.game);
    t.frame();
    t.frame();
    expect(t.linked).toEqual([]);
    expect(t.quad.finalizeTextureCount).toHaveBeenCalledTimes(2);
    t.frame();
    expect(t.linked).toEqual([1]);
    t.frame();
    t.frame();
    t.frame();
    expect(t.linked).toEqual([1, 2]);
    expect(t.listeners.size).toBe(0);
  });

  it("can be stopped early and skips Canvas / missing batch handlers", () => {
    const t = fakeGame(4);
    const stop = prewarmBatchShaders(t.game);
    stop();
    t.frame();
    expect(t.linked).toEqual([]);
    const events = { on: vi.fn(), off: vi.fn() };
    prewarmBatchShaders({ renderer: null, events })();
    prewarmBatchShaders({
      renderer: { renderNodes: { getNode: () => null } },
      events,
    })();
    expect(events.on).not.toHaveBeenCalled();
  });

  it("treats a bogus texture limit as one", () => {
    const t = fakeGame(0);
    prewarmBatchShaders(t.game);
    t.frame();
    expect(t.linked).toEqual([1]);
    expect(t.listeners.size).toBe(0);
  });
});
