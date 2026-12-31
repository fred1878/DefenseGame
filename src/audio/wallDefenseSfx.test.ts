import { describe, expect, it } from "vitest";
import { asScene, fakeScene } from "../test/fakeScene";
import { playWallDefenseSfx, type WallDefenseSfxId } from "./wallDefenseSfx";

const KEYS: Record<WallDefenseSfxId, string> = {
  wall_sentry: "sfx_wall_sentry_shot_01",
  pitch_spouts: "sfx_pitch_spray_01",
  wall_scorpion: "sfx_wall_scorpion_fire_01",
  ward_stones: "sfx_ward_proc_01",
  witchfire_braziers: "sfx_brazier_burst_01",
  rallying_cry: "sfx_rally_cry_01",
  beacon_flare: "sfx_beacon_flare_01",
};

describe("playWallDefenseSfx", () => {
  it("plays the matching cue on every defense clip start", () => {
    for (const [id, key] of Object.entries(KEYS)) {
      const scene = fakeScene({ audio: [key] });
      playWallDefenseSfx(asScene(scene), id as WallDefenseSfxId);
      expect(scene.sound.play).toHaveBeenCalledWith(
        key,
        expect.objectContaining({ volume: expect.any(Number) }),
      );
    }
  });

  it("is silent when the cue is missing from the audio cache", () => {
    const scene = fakeScene();
    playWallDefenseSfx(asScene(scene), "wall_sentry");
    expect(scene.sound.play).not.toHaveBeenCalled();
  });
});
