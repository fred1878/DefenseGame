import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import {
  clipScreenRect,
  readTouchDebugClip,
  writeTouchDebugClip,
} from "./touchDebugClip";

describe("touchDebugClip", () => {
  it("stores a clip only when the object accepts data", () => {
    const data = new Map<string, unknown>();
    const go = {
      setData: (key: string, value: unknown) => {
        data.set(key, value);
      },
      getData: (key: string) => data.get(key),
    } as unknown as Phaser.GameObjects.GameObject;
    const clip = { top: 10, bottom: 40, left: 0, right: 20 };
    writeTouchDebugClip(go, clip);
    expect(readTouchDebugClip(go)).toEqual(clip);
    writeTouchDebugClip({} as Phaser.GameObjects.GameObject, clip);
    expect(readTouchDebugClip({} as Phaser.GameObjects.GameObject)).toBeNull();
  });

  it("ignores a data value that is not a clip", () => {
    const go = {
      getData: vi.fn(() => "nope"),
    } as unknown as Phaser.GameObjects.GameObject;
    expect(readTouchDebugClip(go)).toBeNull();
  });

  it("trims a rect to the clip and drops one that misses it", () => {
    const clip = { top: 10, bottom: 30 };
    expect(clipScreenRect({ x: 0, y: 0, width: 40, height: 25 }, clip)).toEqual(
      { x: 0, y: 10, width: 40, height: 15 },
    );
    expect(
      clipScreenRect({ x: 0, y: 40, width: 10, height: 10 }, clip),
    ).toBeNull();
  });
});
