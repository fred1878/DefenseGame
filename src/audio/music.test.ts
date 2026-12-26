import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activeMusicTrack,
  MUSIC_VOLUME,
  playMusic,
  refreshMusicVolume,
  stopMusic,
} from "./music";
import { setMusicVolumePercent } from "./musicVolume";
import { setSfxVolumePercent } from "./sfxVolume";
import { asScene, fakeScene } from "../test/fakeScene";

const ALL_TRACKS = [
  "music_day_planner",
  "music_adventure",
  "music_town",
  "music_defense",
];

function musicScene(audio: string[] = ALL_TRACKS) {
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
  setMusicVolumePercent(100);
});

describe("music", () => {
  it("stays silent when the track has not loaded or the music volume is muted", () => {
    const missing = musicScene([]);
    playMusic(missing.scene, "day_planner");
    expect(missing.add).not.toHaveBeenCalled();
    expect(activeMusicTrack()).toBeNull();

    const muted = musicScene();
    setMusicVolumePercent(0);
    playMusic(muted.scene, "town");
    expect(muted.add).not.toHaveBeenCalled();
    expect(activeMusicTrack()).toBeNull();
    // The same muted request is not replayed on every frame.
    playMusic(muted.scene, "town");
    expect(muted.add).not.toHaveBeenCalled();

    // Unmuting starts the waiting request.
    setMusicVolumePercent(50);
    refreshMusicVolume();
    expect(activeMusicTrack()).toBe("town");
    expect(muted.add).toHaveBeenCalledWith("music_town", {
      loop: true,
      volume: MUSIC_VOLUME * 0.5,
    });
  });

  it("loops a track once and replaces it when the screen changes", () => {
    const { scene, sound, add } = musicScene();
    playMusic(scene, "town");
    expect(activeMusicTrack()).toBe("town");
    expect(add).toHaveBeenCalledWith("music_town", {
      loop: true,
      volume: MUSIC_VOLUME,
    });
    expect(sound.play).toHaveBeenCalledOnce();

    playMusic(scene, "town");
    expect(add).toHaveBeenCalledOnce();

    playMusic(scene, "defense");
    expect(sound.stop).toHaveBeenCalledOnce();
    expect(sound.destroy).toHaveBeenCalledOnce();
    expect(activeMusicTrack()).toBe("defense");
    expect(add).toHaveBeenLastCalledWith("music_defense", {
      loop: true,
      volume: MUSIC_VOLUME,
    });
  });

  it("keeps SFX volume separate from music volume", () => {
    const { scene, add } = musicScene();
    setSfxVolumePercent(0);
    playMusic(scene, "adventure");
    expect(activeMusicTrack()).toBe("adventure");
    expect(add).toHaveBeenCalledWith("music_adventure", {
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

    // Still playing only for `first`: a second scene's stop does not mute it.
    setMusicVolumePercent(40);
    refreshMusicVolume();
    expect(first.sound.setVolume).toHaveBeenCalledWith(MUSIC_VOLUME * 0.4);

    stopMusic(first.scene);
    expect(activeMusicTrack()).toBeNull();
    stopMusic(first.scene);
    expect(first.sound.stop).toHaveBeenCalledOnce();

    refreshMusicVolume();
    expect(first.sound.setVolume).toHaveBeenCalledOnce();

    // A muted request is still only owned by its own scene.
    setMusicVolumePercent(0);
    playMusic(first.scene, "town");
    stopMusic(second.scene);
    setMusicVolumePercent(100);
    refreshMusicVolume();
    expect(activeMusicTrack()).toBe("town");
    stopMusic();
    expect(activeMusicTrack()).toBeNull();
    refreshMusicVolume();
    expect(activeMusicTrack()).toBeNull();

    // Stopping a scene with only a muted request clears the request.
    setMusicVolumePercent(0);
    playMusic(first.scene, "adventure");
    stopMusic(first.scene);
    setMusicVolumePercent(100);
    refreshMusicVolume();
    expect(activeMusicTrack()).toBeNull();
  });
});
