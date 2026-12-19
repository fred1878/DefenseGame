import { describe, expect, it, vi } from "vitest";
import { playSfx } from "./playSfx";

describe("playSfx branch closure", () => {
  it("does not play a clip at zero volume", () => {
    const play = vi.fn();
    const scene = {
      cache: { audio: { exists: () => true } },
      sound: { play },
    } as unknown as Phaser.Scene;

    playSfx(scene, "hit", 0);

    expect(play).not.toHaveBeenCalled();
  });
});
