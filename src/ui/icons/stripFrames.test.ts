import { describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import { ensureAllStripFrames, stripFrame } from "./stripFrames";

const strip = { key: "strip_48", file: "x.png", size: 48 };
const names = ["alpha", "beta", "gamma"] as const;

describe("stripFrames", () => {
  it("returns null before the strip has loaded", () => {
    expect(stripFrame(asScene(fakeScene()), strip, names, "alpha")).toBeNull();
  });

  it("adds one frame on first use", () => {
    const frames = new Set<string>();
    const tex = {
      has: (n: string) => frames.has(n),
      add: vi.fn((n: string) => frames.add(n)),
      setFilter: vi.fn(),
    };
    const scene = {
      textures: { exists: () => true, get: () => tex },
    } as never;
    expect(stripFrame(scene, strip, names, "beta")).toEqual({
      key: "strip_48",
      frame: "beta",
    });
    expect(tex.add).toHaveBeenCalledTimes(1);
    expect(tex.add).toHaveBeenCalledWith("beta", 0, 48, 0, 48, 48);
    expect(stripFrame(scene, strip, names, "gamma")?.frame).toBe("gamma");
    expect(tex.add).toHaveBeenCalledTimes(2);
  });

  it("ignores unknown frame names and missing strips", () => {
    const tex = {
      has: () => false,
      add: vi.fn(),
      setFilter: vi.fn(),
    };
    const scene = {
      textures: { exists: () => true, get: () => tex },
    } as never;
    expect(
      stripFrame(scene, strip, names, "missing" as (typeof names)[number]),
    ).toBeNull();
    ensureAllStripFrames(asScene(fakeScene()), strip, names);
    expect(tex.add).not.toHaveBeenCalled();
  });

  it("slices every cell when the talent panel warms the strip", () => {
    const frames = new Set<string>();
    const tex = {
      has: (n: string) => frames.has(n),
      add: vi.fn((n: string, ...args: unknown[]) => {
        frames.add(n);
        return args;
      }),
      setFilter: vi.fn(),
    };
    const scene = {
      textures: { exists: () => true, get: () => tex },
    } as never;
    ensureAllStripFrames(scene, strip, names);
    expect(tex.add).toHaveBeenCalledTimes(3);
    expect(tex.setFilter).toHaveBeenCalledTimes(1);
    ensureAllStripFrames(scene, strip, names);
    expect(tex.add).toHaveBeenCalledTimes(3);
    expect(tex.setFilter).toHaveBeenCalledTimes(1);
  });
});
