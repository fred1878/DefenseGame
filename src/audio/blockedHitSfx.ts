import type Phaser from "phaser";
import { sfxVolumes } from "../config/audio";

/**
 * Armour clank for a hit the gear aegis ignored. There is no dedicated block
 * clip yet, so this reuses the equip clank at the volume authored for it.
 */
export const BLOCKED_HIT_SFX_KEY = "sfx_ui_equip";

/** Play the block cue; silent when the clip has not loaded (tests, slow loads). */
export function playBlockedHitSfx(scene: Phaser.Scene): void {
  if (!scene.cache?.audio?.exists(BLOCKED_HIT_SFX_KEY)) return;
  scene.sound.play(BLOCKED_HIT_SFX_KEY, {
    volume: sfxVolumes().uiEquipVolume,
  });
}
