import type Phaser from "phaser";
import { createFrameAnim } from "./frameAnimations";

/** Enemy burn follower layers: PVFX ambient loops + small OGA flame strips. */

export const BURN_STATUS_FX_ROOT = "assets/combat/fx/burn";
export const BURN_STATUS_PVFX_ROOT = "assets/combat/fx/pvfx";

type UniformSheetAsset = {
  load: "spritesheet";
  key: string;
  anim: string;
  file: string;
  root: string;
  frameWidth: number;
  frameHeight: number;
  frameCount: number;
  frameRate: number;
};

type PackedImageAsset = {
  load: "image";
  key: string;
  anim: string;
  file: string;
  root: string;
  frameRate: number;
  rects: ReadonlyArray<{
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
};

export type BurnStatusFxAsset = UniformSheetAsset | PackedImageAsset;

/** 7×3 ember motes (omit the clipped eighth column on the export sheet). */
const EMBER_MOTE_RECTS = Array.from({ length: 3 }, (_, row) =>
  Array.from({ length: 7 }, (_, col) => ({
    x: col * 64,
    y: row * 64,
    width: 64,
    height: 64,
  })),
).flat();

/** Rising embers: first two rows that fit the authored sheet height. */
const RISING_EMBER_RECTS = Array.from({ length: 2 }, (_, row) =>
  Array.from({ length: 7 }, (_, col) => ({
    x: col * 64,
    y: row * 96,
    width: 64,
    height: 96,
  })),
).flat();

export const BURN_STATUS_FX_ASSETS: readonly BurnStatusFxAsset[] = [
  {
    load: "spritesheet",
    key: "fx_burn_status_oga_fire2",
    anim: "burn_status_oga_fire2_loop",
    file: "oga-pixel-fire2-24x6.png",
    root: BURN_STATUS_FX_ROOT,
    frameWidth: 24,
    frameHeight: 24,
    frameCount: 6,
    frameRate: 14,
  },
  {
    load: "spritesheet",
    key: "fx_burn_status_oga_flame_d",
    anim: "burn_status_oga_flame_d_loop",
    file: "oga-zonked-flame-d.png",
    root: BURN_STATUS_FX_ROOT,
    frameWidth: 24,
    frameHeight: 54,
    frameCount: 6,
    frameRate: 12,
  },
  {
    load: "spritesheet",
    key: "fx_burn_status_pvfx_candle",
    anim: "burn_status_pvfx_candle_loop",
    file: "ambient-candle-flame.png",
    root: BURN_STATUS_PVFX_ROOT,
    frameWidth: 12,
    frameHeight: 20,
    frameCount: 16,
    frameRate: 1000 / 75,
  },
  {
    load: "image",
    key: "fx_burn_status_pvfx_motes_ember",
    anim: "burn_status_pvfx_motes_ember_loop",
    file: "ambient-magic-motes-variants-ember.png",
    root: BURN_STATUS_PVFX_ROOT,
    frameRate: 1000 / 70,
    rects: EMBER_MOTE_RECTS,
  },
  {
    load: "image",
    key: "fx_burn_status_pvfx_rising_embers",
    anim: "burn_status_pvfx_rising_embers_loop",
    file: "ambient-rising-embers.png",
    root: BURN_STATUS_PVFX_ROOT,
    frameRate: 1000 / 70,
    rects: RISING_EMBER_RECTS,
  },
] as const;

export const BURN_STATUS_FX_TEXTURE = {
  ogaFire2: "fx_burn_status_oga_fire2",
  ogaFlameD: "fx_burn_status_oga_flame_d",
  candle: "fx_burn_status_pvfx_candle",
  motesEmber: "fx_burn_status_pvfx_motes_ember",
  risingEmbers: "fx_burn_status_pvfx_rising_embers",
} as const;

export const BURN_STATUS_FX_ANIM = {
  ogaFire2: "burn_status_oga_fire2_loop",
  ogaFlameD: "burn_status_oga_flame_d_loop",
  candle: "burn_status_pvfx_candle_loop",
  motesEmber: "burn_status_pvfx_motes_ember_loop",
  risingEmbers: "burn_status_pvfx_rising_embers_loop",
} as const;

function ensurePackedTextureFrames(
  scene: Phaser.Scene,
  textureKey: string,
  rects: ReadonlyArray<{
    x: number;
    y: number;
    width: number;
    height: number;
  }>,
): void {
  const texture = scene.textures.get(textureKey);
  if (!texture) return;
  for (let i = 0; i < rects.length; i++) {
    const name = String(i);
    if (texture.has(name)) continue;
    const rect = rects[i]!;
    texture.add(name, 0, rect.x, rect.y, rect.width, rect.height);
  }
}

function createPackedLoopAnim(
  scene: Phaser.Scene,
  animKey: string,
  textureKey: string,
  rects: ReadonlyArray<{
    x: number;
    y: number;
    width: number;
    height: number;
  }>,
  frameRate: number,
): void {
  if (!scene.textures.exists(textureKey) || scene.anims.exists(animKey)) return;
  ensurePackedTextureFrames(scene, textureKey, rects);
  scene.anims.create({
    key: animKey,
    frames: scene.anims.generateFrameNumbers(textureKey, {
      start: 0,
      end: rects.length - 1,
    }),
    frameRate,
    repeat: -1,
  });
}

export function burnStatusFxPackLoaded(scene: Phaser.Scene): boolean {
  if (!scene?.textures?.exists) return false;
  return BURN_STATUS_FX_ASSETS.every((a) => scene.textures.exists(a.key));
}

export function assertBurnStatusFxReady(
  scene: Phaser.Scene,
  context: string,
): void {
  registerBurnStatusFxAnimations(scene);
  const missingTextures = burnStatusFxPackLoaded(scene)
    ? []
    : BURN_STATUS_FX_ASSETS.filter((a) => !scene.textures.exists(a.key)).map(
        (a) => a.key,
      );
  const missingAnims = Object.values(BURN_STATUS_FX_ANIM).filter(
    (key) => !(scene.anims?.exists(key) ?? false),
  );
  if (missingTextures.length === 0 && missingAnims.length === 0) return;
  throw new Error(
    `Burn status FX not ready (${context}): missing textures [${missingTextures.join(", ")}]; missing anims [${missingAnims.join(", ")}]`,
  );
}

export function registerBurnStatusFxAnimations(scene: Phaser.Scene): void {
  for (const entry of BURN_STATUS_FX_ASSETS) {
    if (!scene.textures.exists(entry.key)) continue;
    if (entry.load === "spritesheet") {
      createFrameAnim(
        scene,
        entry.anim,
        entry.key,
        0,
        entry.frameCount - 1,
        entry.frameRate,
        -1,
      );
    } else {
      createPackedLoopAnim(
        scene,
        entry.anim,
        entry.key,
        entry.rects,
        entry.frameRate,
      );
    }
  }
}
