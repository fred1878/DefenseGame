import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { FakeEmitter } from "../../test/fakeInput";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";
import { createTouchButton } from "./touchButtonFactories";
import {
  hitAreaLocalPointToScreen,
  interactiveObjectScreenRect,
} from "./touchButtonGeometry";
import { bindTapOrLongPress } from "./touchButtonPress";

/** A camera without the optional `rotation` field Phaser 4 omits from its types. */
const bareCamera = () =>
  ({
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    originX: 0.5,
    originY: 0.5,
    scrollX: 0,
    scrollY: 0,
    zoomX: 1,
    zoomY: 1,
  }) as unknown as Phaser.Cameras.Scene2D.Camera;

/** A hit-tested object with no scroll factor: the default is 1. */
const bareObject = (cam: Phaser.Cameras.Scene2D.Camera) =>
  ({
    scene: { cameras: { main: cam } },
    x: 10,
    y: 20,
    scaleX: 1,
    scaleY: 1,
    displayOriginX: 0,
    displayOriginY: 0,
    input: { hitArea: new Phaser.Geom.Rectangle(0, 0, 10, 10) },
  }) as unknown as Phaser.GameObjects.GameObject;

const pointer = (x = 0, y = 0) =>
  ({ id: 1, x, y, isDown: true }) as unknown as Phaser.Input.Pointer;

describe("touch geometry defaults", () => {
  it("treats a camera without rotation as unrotated", () => {
    const cam = bareCamera();
    const rect = interactiveObjectScreenRect(bareObject(cam), cam);
    expect(rect).not.toBeNull();
    expect(rect!.width).toBeGreaterThan(0);
  });

  it("treats a missing scroll factor as 1", () => {
    const cam = bareCamera();
    const obj = bareObject(cam);
    expect(hitAreaLocalPointToScreen(obj, 1, 1, cam)).not.toBeNull();
    expect(interactiveObjectScreenRect(obj, cam)).not.toBeNull();
  });
});

describe("bindTapOrLongPress edges", () => {
  it("skips the hold when the finger has left the button", () => {
    const scene = fakeScene();
    // No input plugin on the object: the binding must not assume one.
    const obj = Object.assign(fakeGameObject("container"), {
      input: undefined,
    });
    const onLongPress = vi.fn();
    bindTapOrLongPress(asScene(scene), obj as never, {
      onTap: vi.fn(),
      onLongPress,
      longPressMs: 100,
    });
    obj.emit("pointerdown", pointer(), 0, 0, { stopPropagation: vi.fn() });
    expect(scene.delayed).toHaveLength(1);
    // The pointer is not over the object, so the hold does not fire.
    scene.delayed[0]!.fn();
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it("binds without a scene clock", () => {
    const input = new FakeEmitter();
    const events = new FakeEmitter();
    const scene = {
      input,
      events,
      tweens: { killTweensOf: vi.fn(), add: vi.fn() },
    } as unknown as Phaser.Scene;
    const obj = fakeGameObject("container");
    expect(() =>
      bindTapOrLongPress(scene, obj as never, {
        onTap: vi.fn(),
        onLongPress: vi.fn(),
        longPressMs: 100,
      }),
    ).not.toThrow();
    expect(() =>
      obj.emit("pointerdown", pointer(), 0, 0, { stopPropagation: vi.fn() }),
    ).not.toThrow();
  });
});

describe("createTouchButton label style", () => {
  it("drops the stroke on a font too small to carry one", () => {
    const scene = fakeScene();
    createTouchButton(asScene(scene), 0, 0, "OK", () => {}, {
      width: 40,
      height: 40,
      fontSize: "6px",
      // A textured button is the only one that ever asks for a stroke.
      frameTextureKey: "missing_frame",
    });
    const text = scene.made("text").find((t) => t.args[2] === "OK")!;
    const style = text.args[3] as { color?: string; stroke?: string };
    expect(style.color).toBeTruthy();
    expect(style.stroke).toBeUndefined();
  });
});
