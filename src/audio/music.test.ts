import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activeMusicTrack,
  MUSIC_VOLUME,
  playMusic,
  refreshMusicVolume,
  stopMusic,
} from "./music";
import { setSfxVolumePercent } from "./sfxVolume";
import { asScene, fakeScene } from "../test/fakeScene";

function musicScene(
  audio: string[] = ["music_day_planner", "music_adventure"],
) {
  const scene = fakeScene({ audio });
  const sound = {
    play: vi.fn(),
    stop: vi.fn(),
    destroy: vi.fn(),
    setVolume: vi.fn(),
  };
  const add = vi.fn(() => sound);
  (scene.sound as unknown as { add: typeof add }).add = add;
  return { scene: asScene(scene), sound, add };
}

afterEach(() => {
  stopMusic();
  setSfxVolumePercent(100);
});

describe("music", () => {
  it("stays silent when the track has not loaded or the volume is muted", () => {
    const missing = musicScene([]);
    playMusic(missing.scene, "day_planner");
    expect(missing.add).not.toHaveBeenCalled();
    expect(activeMusicTrack()).toBeNull();

    const muted = musicScene();
    setSfxVolumePercent(0);
    playMusic(muted.scene, "adventure");
    expect(muted.add).not.toHaveBeenCalled();
    expect(activeMusicTrack()).toBeNull();
  });

  it("loops a track once and replaces it when the screen changes", () => {
    const { scene, sound, add } = musicScene();
    playMusic(scene, "day_planner");
    expect(activeMusicTrack()).toBe("day_planner");
    expect(add).toHaveBeenCalledWith("music_day_planner", {
      loop: true,
      volume: MUSIC_VOLUME,
    });
    expect(sound.play).toHaveBeenCalledOnce();

    playMusic(scene, "day_planner");
    expect(add).toHaveBeenCalledOnce();

    playMusic(scene, "adventure");
    expect(sound.stop).toHaveBeenCalledOnce();
    expect(sound.destroy).toHaveBeenCalledOnce();
    expect(activeMusicTrack()).toBe("adventure");
    expect(add).toHaveBeenLastCalledWith("music_adventure", {
      loop: true,
      volume: MUSIC_VOLUME,
    });
  });

  it("only stops music owned by the given scene and refreshes its volume", () => {
    const first = musicScene();
    const second = musicScene(["music_adventure"]);
    stopMusic();
    playMusic(first.scene, "day_planner");
    stopMusic(second.scene);
    expect(activeMusicTrack()).toBe("day_planner");

    setSfxVolumePercent(50);
    refreshMusicVolume();
    expect(first.sound.setVolume).toHaveBeenCalledWith(MUSIC_VOLUME * 0.5);

    stopMusic(first.scene);
    expect(activeMusicTrack()).toBeNull();
    stopMusic(first.scene);
    expect(first.sound.stop).toHaveBeenCalledOnce();

    refreshMusicVolume();
    expect(first.sound.setVolume).toHaveBeenCalledOnce();
  });
});
