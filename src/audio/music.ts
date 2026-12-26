import type Phaser from "phaser";
import { sfxVolumeScale } from "./sfxVolume";

/** Looping music for the daytime screens. */
export type MusicTrackId = "day_planner" | "adventure";

const TRACK_KEYS: Record<MusicTrackId, string> = {
  day_planner: "music_day_planner",
  adventure: "music_adventure",
};

/** Music sits under the SFX: both use the same volume setting. */
export const MUSIC_VOLUME = 0.35;

type ActiveTrack = {
  scene: Phaser.Scene;
  id: MusicTrackId;
  sound: {
    stop: () => void;
    destroy: () => void;
    setVolume: (value: number) => void;
  };
};

let active: ActiveTrack | null = null;

/**
 * Start looping music for a screen. Silent when the clip has not loaded
 * (tests, slow loads) or the volume is muted, so callers play unconditionally.
 */
export function playMusic(scene: Phaser.Scene, id: MusicTrackId): void {
  if (active && active.scene === scene && active.id === id) return;
  stopMusic();
  if (!scene.cache.audio.exists(TRACK_KEYS[id])) return;
  if (sfxVolumeScale() <= 0) return;
  const sound = scene.sound.add(TRACK_KEYS[id], {
    loop: true,
    volume: MUSIC_VOLUME * sfxVolumeScale(),
  });
  sound.play();
  active = { scene, id, sound };
}

/** Stop the current track; with `scene`, only when that scene owns it. */
export function stopMusic(scene?: Phaser.Scene): void {
  if (!active) return;
  if (scene && active.scene !== scene) return;
  active.sound.stop();
  active.sound.destroy();
  active = null;
}

/** Re-apply the current volume setting to the playing track. */
export function refreshMusicVolume(): void {
  if (!active) return;
  active.sound.setVolume(MUSIC_VOLUME * sfxVolumeScale());
}

/** Which track is playing, or null (tests and E2E). */
export function activeMusicTrack(): MusicTrackId | null {
  return active?.id ?? null;
}
