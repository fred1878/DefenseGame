import type Phaser from "phaser";
import { createFrameAnim } from "./frameAnimations";

/** Autosprite frost nova under `public/assets/combat/fx/frost/`. */

export const FROST_NOVA_FX_ROOT = "assets/combat/fx/frost";

export const FROST_NOVA_FX_ASSETS = [
  {
    key: "fx_frost_nova_autosprite",
    file: "frost-nova-autosprite.png",
    frameWidth: 256,
    frameHeight: 256,
  },
] as const;

export const FROST_NOVA_FX_TEXTURE = {
  burst: "fx_frost_nova_autosprite",
} as const;

export const FROST_NOVA_FX_ANIM = {
  burst: "frost_nova_autosprite_burst",
} as const;

/** Frames in the burst (skip the long tail on the Autosprite strip). */
const BURST_FIRST_FRAME = 0;
const BURST_LAST_FRAME = 11;
const BURST_FRAME_COUNT = BURST_LAST_FRAME - BURST_FIRST_FRAME + 1;

/** Fast pop so instant root reads with the cast, not a slow bloom (~300 ms target). */
export const FROST_NOVA_BURST_FRAME_RATE = 42;

/** Visible ice radius in source art (px from centre to trim edge). */
export const FROST_NOVA_BURST_SOURCE_RADIUS_PX = 118;

export const FROST_NOVA_BURST_ALPHA = 0.92;

export function frostNovaFxPackLoaded(scene: Phaser.Scene): boolean {
  return FROST_NOVA_FX_ASSETS.every((a) => scene.textures.exists(a.key));
}

export function assertFrostNovaFxReady(
  scene: Phaser.Scene,
  context: string,
): void {
  registerFrostNovaFxAnimations(scene);
  const missingTextures = frostNovaFxPackLoaded(scene)
    ? []
    : FROST_NOVA_FX_ASSETS.filter((a) => !scene.textures.exists(a.key)).map(
        (a) => a.key,
      );
  const missingAnims = Object.values(FROST_NOVA_FX_ANIM).filter(
    (key) => !(scene.anims?.exists(key) ?? false),
  );
  if (missingTextures.length === 0 && missingAnims.length === 0) return;
  throw new Error(
    `Frost nova FX not ready (${context}): missing textures [${missingTextures.join(", ")}]; missing anims [${missingAnims.join(", ")}]`,
  );
}

export function registerFrostNovaFxAnimations(scene: Phaser.Scene): void {
  createFrameAnim(
    scene,
    FROST_NOVA_FX_ANIM.burst,
    FROST_NOVA_FX_TEXTURE.burst,
    BURST_FIRST_FRAME,
    BURST_LAST_FRAME,
    FROST_NOVA_BURST_FRAME_RATE,
    0,
  );
}

export function frostNovaBurstDisplaySize(blastRadiusPx: number): {
  width: number;
  height: number;
} {
  const scale = blastRadiusPx / FROST_NOVA_BURST_SOURCE_RADIUS_PX;
  const size = 256 * scale;
  return { width: size, height: size };
}

export function frostNovaBurstFrameCount(): number {
  return BURST_FRAME_COUNT;
}
