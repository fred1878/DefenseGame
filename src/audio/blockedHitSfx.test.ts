import { describe, expect, it, vi } from "vitest";
import { BLOCKED_HIT_SFX_KEY, playBlockedHitSfx } from "./blockedHitSfx";

describe("playBlockedHitSfx", () => {
  it("skips playback when the clip is not in the audio cache", () => {
    const play = vi.fn();
    playBlockedHitSfx({
      cache: { audio: { exists: () => false } },
      sound: { play },
    } as unknown as Phaser.Scene);
    expect(play).not.toHaveBeenCalled();
  });

  it("plays the block clip when the cache has it", () => {
    const play = vi.fn();
    playBlockedHitSfx({
      cache: { audio: { exists: () => true } },
      sound: { play },
    } as unknown as Phaser.Scene);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play.mock.calls[0]?.[0]).toBe(BLOCKED_HIT_SFX_KEY);
  });
});
