import { describe, expect, it, vi } from "vitest";
import {
  createTalentTapGesture,
  DOUBLE_TAP_MS,
  isDoubleTap,
  nodeIdOf,
  type TalentTapRect,
  tapIdAt,
} from "./talentTapGesture";

const rect = (
  x: number,
  y: number,
  onTap = () => undefined,
): TalentTapRect => ({
  x,
  y,
  w: 40,
  h: 20,
  onTap,
});

function taps(): Map<string, TalentTapRect> {
  return new Map<string, TalentTapRect>([
    ["node-a1", rect(100, 100)],
    ["tree-b", rect(200, 100)],
  ]);
}

function host(
  overrides: Partial<Parameters<typeof createTalentTapGesture>[0]> = {},
) {
  const events: string[] = [];
  const gesture = createTalentTapGesture({
    taps: () => taps(),
    stopped: () => false,
    hideHover: () => events.push("hide"),
    showHover: (id) => events.push(`show:${id}`),
    learn: () => events.push("learn"),
    now: () => 1_000,
    ...overrides,
  });
  return { gesture, events };
}

describe("tapIdAt", () => {
  it("hits a rect inside its bounds and misses outside them", () => {
    const map = taps();
    expect(tapIdAt(map, 100, 100)).toBe("node-a1");
    expect(tapIdAt(map, 119, 109)).toBe("node-a1");
    expect(tapIdAt(map, 121, 100)).toBeNull();
    expect(tapIdAt(map, 300, 300)).toBeNull();
  });

  it("gives a shared edge to the first registration", () => {
    const map = new Map<string, TalentTapRect>([
      ["first", rect(100, 100)],
      ["second", rect(120, 100)],
    ]);
    expect(tapIdAt(map, 120, 100)).toBe("first");
  });
});

describe("nodeIdOf", () => {
  it("strips the node prefix and rejects other targets", () => {
    expect(nodeIdOf("node-a2y")).toBe("a2y");
    expect(nodeIdOf("tree-b")).toBeNull();
    expect(nodeIdOf("nav")).toBeNull();
    expect(nodeIdOf("pact-p1")).toBeNull();
  });
});

describe("isDoubleTap", () => {
  it("needs the same node inside the window", () => {
    expect(isDoubleTap("node-a1", 1_000, "node-a1", 1_000 + 600)).toBe(true);
    expect(isDoubleTap("node-a1", 1_000, "node-a2x", 1_100)).toBe(false);
    expect(isDoubleTap("node-a1", 1_000, "node-a1", 1_000 + 601)).toBe(false);
    expect(isDoubleTap(null, 0, "node-a1", 1_000)).toBe(false);
  });

  it("never fires on a chip or a nav row", () => {
    expect(isDoubleTap("tree-b", 1_000, "tree-b", 1_100)).toBe(false);
    expect(DOUBLE_TAP_MS).toBe(600);
  });
});

describe("createTalentTapGesture", () => {
  it("runs a tap when the press and the release hit the same target", () => {
    const onTap = vi.fn();
    const map = new Map<string, TalentTapRect>([
      ["node-a1", rect(100, 100, onTap)],
    ]);
    const { gesture, events } = host({ taps: () => map });
    gesture.down({ x: 100, y: 100, id: 1 });
    gesture.up({ x: 100, y: 100, id: 1 });
    expect(onTap).toHaveBeenCalledOnce();
    // A tap on a node floats its requirement line.
    expect(events).toContain("show:a1");
  });

  it("ignores a drag that starts and ends on different targets", () => {
    const onTap = vi.fn();
    const map = new Map<string, TalentTapRect>([
      ["node-a1", rect(100, 100, onTap)],
    ]);
    const { gesture } = host({ taps: () => map });
    gesture.down({ x: 4, y: 4, id: 1 });
    gesture.up({ x: 100, y: 100, id: 1 });
    expect(onTap).not.toHaveBeenCalled();
  });

  it("ignores a release by another pointer", () => {
    const onTap = vi.fn();
    const map = new Map<string, TalentTapRect>([
      ["node-a1", rect(100, 100, onTap)],
    ]);
    const { gesture } = host({ taps: () => map });
    gesture.down({ x: 100, y: 100, id: 7 });
    gesture.up({ x: 100, y: 100, id: 8 });
    expect(onTap).not.toHaveBeenCalled();
  });

  it("learns on a second tap on the same node inside the window", () => {
    const onTap = vi.fn();
    const map = new Map<string, TalentTapRect>([
      ["node-a1", rect(100, 100, onTap)],
    ]);
    const { gesture, events } = host({ taps: () => map });
    gesture.down({ x: 100, y: 100, id: 1 });
    gesture.up({ x: 100, y: 100, id: 1 });
    expect(events).not.toContain("learn");
    gesture.down({ x: 100, y: 100, id: 1 });
    gesture.up({ x: 100, y: 100, id: 1 });
    expect(onTap).toHaveBeenCalledTimes(2);
    expect(events).toContain("learn");
  });

  it("hides the preview when a press lands off a node and shows it on a hover", () => {
    const { gesture, events } = host();
    gesture.down({ x: 200, y: 100, id: 1 });
    expect(events).toContain("hide");
    events.length = 0;
    gesture.down({ x: 100, y: 100, id: 1 });
    expect(events).not.toContain("hide");
    gesture.move({ x: 100, y: 100 });
    expect(events).toContain("show:a1");
    events.length = 0;
    gesture.move({ x: 400, y: 400 });
    expect(events).toEqual(["hide"]);
  });

  it("resets the press and double-tap state on cancel", () => {
    const { gesture, events } = host();
    gesture.down({ x: 100, y: 100, id: 1 });
    gesture.cancel();
    gesture.up({ x: 100, y: 100, id: 1 });
    expect(events).not.toContain("learn");
    expect(events.filter((e) => e === "shownode")).toHaveLength(0);
  });

  it("does nothing once the panel is destroyed", () => {
    const onTap = vi.fn();
    const map = new Map<string, TalentTapRect>([
      ["node-a1", rect(100, 100, onTap)],
    ]);
    const { gesture, events } = host({ taps: () => map, stopped: () => true });
    gesture.down({ x: 100, y: 100, id: 1 });
    gesture.up({ x: 100, y: 100, id: 1 });
    gesture.move({ x: 100, y: 100 });
    expect(onTap).not.toHaveBeenCalled();
    expect(events.filter((e) => e.startsWith("show"))).toEqual([]);
  });
});
