import type Phaser from "phaser";
import { musicVolumeScale } from "./musicVolume";
import { fxAudioGuard } from "../content/fxGuard";

/** Looping music for every gameplay screen. */
export type MusicTrackId = "day_planner" | "adventure" | "town" | "defense";

const TRACK_KEYS: Record<MusicTrackId, string> = {
  day_planner: "music_day_planner",
  adventure: "music_adventure",
  town: "music_town",
  defense: "music_defense",
};

/** Base track level; the player's music volume scales it. */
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

type TrackRequest = { scene: Phaser.Scene; id: MusicTrackId };

let active: ActiveTrack | null = null;
/** The track this screen wants, kept while muted so unmuting can start it. */
let desired: TrackRequest | null = null;

function startTrack(request: TrackRequest): void {
  const { scene, id } = request;
  if (!fxAudioGuard(scene, [TRACK_KEYS[id]], "music")) return;
  if (musicVolumeScale() <= 0) return;
  const sound = scene.sound.add(TRACK_KEYS[id], {
    loop: true,
    volume: MUSIC_VOLUME * musicVolumeScale(),
  });
  sound.play();
  active = { scene, id, sound };
}

function stopActive(): void {
  if (!active) return;
  active.sound.stop();
  active.sound.destroy();
  active = null;
}

/**
 * Start looping music for a screen. Silent when the clip has not loaded
 * (tests, slow loads) or the music volume is muted, so callers play
 * unconditionally. A muted request is remembered and starts on unmute.
 */
export function playMusic(scene: Phaser.Scene, id: MusicTrackId): void {
  if (active && active.scene === scene && active.id === id) return;
  if (!active && desired && desired.scene === scene && desired.id === id)
    return;
  stopActive();
  desired = { scene, id };
  startTrack(desired);
}

/** Stop the current track; with `scene`, only when that scene owns it. */
export function stopMusic(scene?: Phaser.Scene): void {
  if (!scene) {
    stopActive();
    desired = null;
    return;
  }
  if (active?.scene === scene) stopActive();
  if (desired?.scene === scene) desired = null;
}

/** Re-apply the music volume setting to the playing (or muted wanted) track. */
export function refreshMusicVolume(): void {
  if (active) {
    active.sound.setVolume(MUSIC_VOLUME * musicVolumeScale());
    return;
  }
  if (desired) startTrack(desired);
}

/** Which track is playing, or null (tests and E2E). */
export function activeMusicTrack(): MusicTrackId | null {
  return active?.id ?? null;
}
