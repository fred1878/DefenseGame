import { describe, expect, it, vi } from "vitest";
import Phaser from "phaser";
import { collectInteractiveScreenRects } from "./collectInteractiveScreenRects";
import { TOUCH_DEBUG_CLIP_KEY } from "./touchDebugClip";

vi.mock("../ui/touch/touchButton", () => ({
  interactiveObjectScreenRect: (obj: Phaser.GameObjects.GameObject) => {
    const tag = (obj as { __rectTag?: string }).__rectTag;
    if (!tag) return null;
    if (tag === "a") return { x: 0, y: 0, width: 40, height: 40 };
    if (tag === "b") return { x: 50, y: 0, width: 30, height: 30 };
    if (tag === "zero") return { x: 0, y: 0, width: 0, height: 10 };
    if (tag === "wide") return { x: 0, y: 0, width: 100, height: 200 };
    return null;
  },
}));

function fakeInteractive(
  tag: string,
  opts?: { enabled?: boolean; active?: boolean },
): Phaser.GameObjects.GameObject {
  const enabled = opts?.enabled ?? true;
  const active = opts?.active ?? true;
  return {
    __rectTag: tag,
    active,
    input: enabled
      ? { enabled: true, hitArea: new Phaser.Geom.Rectangle(-10, -10, 20, 20) }
      : { enabled: false },
  } as unknown as Phaser.GameObjects.GameObject;
}

function fakeContainer(
  children: Phaser.GameObjects.GameObject[],
): Phaser.GameObjects.Container {
  return {
    active: true,
    input: undefined,
    list: children,
  } as unknown as Phaser.GameObjects.Container;
}

function fakeScene(roots: Phaser.GameObjects.GameObject[]): Phaser.Scene {
  return {
    children: { list: roots },
    cameras: { main: {} },
  } as unknown as Phaser.Scene;
}

describe("collectInteractiveScreenRects", () => {
  it("collects enabled interactives with hit areas from the display list", () => {
    const scene = fakeScene([
      fakeInteractive("a"),
      fakeInteractive("b"),
      fakeInteractive("none", { enabled: false }),
    ]);
    const rects = collectInteractiveScreenRects(scene);
    expect(rects).toHaveLength(2);
    expect(rects[0]).toEqual({ x: 0, y: 0, width: 40, height: 40 });
  });

  it("walks container children recursively", () => {
    const scene = fakeScene([
      fakeContainer([fakeInteractive("b")]),
      fakeInteractive("a"),
    ]);
    expect(collectInteractiveScreenRects(scene)).toHaveLength(2);
  });

  it("dedupes the same object visited twice", () => {
    const leaf = fakeInteractive("a");
    const scene = fakeScene([fakeContainer([leaf]), leaf]);
    expect(collectInteractiveScreenRects(scene)).toHaveLength(1);
  });

  it("skips objects in the skip set", () => {
    const skipped = fakeInteractive("a");
    const scene = fakeScene([skipped, fakeInteractive("b")]);
    expect(
      collectInteractiveScreenRects(scene, { skip: [skipped] }),
    ).toHaveLength(1);
  });

  it("skips interactive objects with no or zero-size screen rect", () => {
    const scene = fakeScene([
      fakeInteractive("zero"),
      fakeInteractive(""),
      fakeInteractive("a"),
    ]);
    expect(collectInteractiveScreenRects(scene)).toHaveLength(1);
  });

  it("skips a hidden container and the hit areas kept inside it", () => {
    const hidden = fakeContainer([fakeInteractive("b")]);
    (hidden as { visible?: boolean }).visible = false;
    const scene = fakeScene([hidden, fakeInteractive("a")]);
    expect(collectInteractiveScreenRects(scene)).toEqual([
      { x: 0, y: 0, width: 40, height: 40 },
    ]);
  });

  it("uses willRender so a culled object is left out", () => {
    const culled = fakeInteractive("b") as Phaser.GameObjects.GameObject & {
      willRender: () => boolean;
    };
    culled.willRender = () => false;
    const shown = fakeInteractive("a") as Phaser.GameObjects.GameObject & {
      willRender: () => boolean;
    };
    shown.willRender = () => true;
    const camera = {} as Phaser.Cameras.Scene2D.Camera;
    const scene = fakeScene([culled, shown]);
    expect(collectInteractiveScreenRects(scene, { camera })).toEqual([
      { x: 0, y: 0, width: 40, height: 40 },
    ]);
  });

  it("clips a scrolled row to the list viewport and drops one outside it", () => {
    const list = fakeContainer([fakeInteractive("wide"), fakeInteractive("a")]);
    (list as { getData?: (key: string) => unknown }).getData = (key) =>
      key === TOUCH_DEBUG_CLIP_KEY
        ? { top: 40, bottom: 120, left: 10, right: 80 }
        : undefined;
    const scene = fakeScene([list]);
    expect(collectInteractiveScreenRects(scene)).toEqual([
      { x: 10, y: 40, width: 70, height: 80 },
    ]);
  });
});
