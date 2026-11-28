import type Phaser from "phaser";
import { sfxVolumes } from "../config/audio";
import { playSfx } from "./playSfx";

/**
 * Armour clank for a hit the gear aegis ignored. There is no dedicated block
 * clip yet, so this reuses the equip clank at the volume authored for it.
 */
export const BLOCKED_HIT_SFX_KEY = "sfx_ui_equip";

/** Play the block cue; silent when the clip has not loaded (tests, slow loads). */
export function playBlockedHitSfx(scene: Phaser.Scene): void {
  playSfx(scene, BLOCKED_HIT_SFX_KEY, sfxVolumes().uiEquipVolume);
}
