import type Phaser from "phaser";
import { sfxVolumeScale } from "./sfxVolume";
import { fxAudioGuard } from "../content/fxGuard";

/**
 * Play a cached clip once at `volume` (scaled by the SFX volume setting).
 * Silent when the audio cache or the clip is missing, which is the case in
 * tests, headless harnesses and on a slow load, so every caller can play
 * unconditionally.
 */
export function playSfx(
  scene: Phaser.Scene,
  key: string,
  volume: number,
): void {
  if (!fxAudioGuard(scene, [key], "playSfx")) return;
  const scaled = volume * sfxVolumeScale();
  if (scaled <= 0) return;
  scene.sound.play(key, { volume: scaled });
}
