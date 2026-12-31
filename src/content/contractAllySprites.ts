import type Phaser from "phaser";
import type { PlayerDirection } from "./assets";
import {
  PLAYER_FEET_BELOW_CENTER_WU,
  playerClipPlacement,
} from "./playerSpriteSheets";

/**
 * Contract-ally 8-direction sheets under
 * `public/assets/sprites/allies/<allyId>/`. Each clip is one packed PNG in the
 * hero layout: rows s, se, e, ne, n, nw, w, sw, 96x96 cells, frames left to
 * right. Frame counts are read from the loaded sheet width so a drop-in
 * replacement with the same layout registers without a code change.
 */

export const CONTRACT_ALLY_SPRITE_IDS = [
  "militia-captain",
  "chapel-medic",
  "snare-setter",
  "squire",
] as const;

export type ContractAllySpriteId = (typeof CONTRACT_ALLY_SPRITE_IDS)[number];

export const CONTRACT_ALLY_ANIM_CLIPS = ["idle", "walk", "attack"] as const;

export type ContractAllyAnimClip = (typeof CONTRACT_ALLY_ANIM_CLIPS)[number];

/** Square cell size shared by every contract-ally sheet. */
export const CONTRACT_ALLY_SHEET_CELL = 96;

/** Packed sheet row order, top to bottom. */
export const CONTRACT_ALLY_DIRECTIONS: readonly PlayerDirection[] = [
  "s",
  "se",
  "e",
  "ne",
  "n",
  "nw",
  "w",
  "sw",
];

const OCTANT_FROM_EAST: readonly PlayerDirection[] = [
  "e",
  "se",
  "s",
  "sw",
  "w",
  "nw",
  "n",
  "ne",
];

type ContractAllyClipSpec = {
  frameRate: number;
  loop: boolean;
};

/** Playback copied from the hero idle / walk / attack cadence. */
export const CONTRACT_ALLY_ANIM_SPEC: Record<
  ContractAllyAnimClip,
  ContractAllyClipSpec
> = {
  idle: { frameRate: 2, loop: true },
  walk: { frameRate: 1000 / 130, loop: true },
  attack: { frameRate: 10, loop: false },
};

export type ContractAllySpriteSheetAsset = {
  allyId: ContractAllySpriteId;
  clip: ContractAllyAnimClip;
  key: string;
  file: string;
  frameWidth: number;
  frameHeight: number;
};

/** Texture key for one ally clip sheet. */
export function contractAllyClipTexture(
  allyId: string,
  clip: ContractAllyAnimClip,
): string {
  return `contract_ally_${allyId.replaceAll("-", "_")}_${clip}`;
}

/** Animation key for one ally clip and facing. */
export function contractAllyAnimKey(
  allyId: string,
  clip: ContractAllyAnimClip,
  dir: PlayerDirection,
): string {
  return `${contractAllyClipTexture(allyId, clip)}_${dir}`;
}

function sheetFile(allyId: ContractAllySpriteId, clip: ContractAllyAnimClip) {
  return `sprites/allies/${allyId}/${allyId}-${clip}_8dir.png`;
}

/** Loader rows: one spritesheet per ally and clip. Rotations strips stay unloaded. */
export const CONTRACT_ALLY_SPRITE_SHEET_ASSETS: readonly ContractAllySpriteSheetAsset[] =
  CONTRACT_ALLY_SPRITE_IDS.flatMap((allyId) =>
    CONTRACT_ALLY_ANIM_CLIPS.map((clip) => ({
      allyId,
      clip,
      key: contractAllyClipTexture(allyId, clip),
      file: sheetFile(allyId, clip),
      frameWidth: CONTRACT_ALLY_SHEET_CELL,
      frameHeight: CONTRACT_ALLY_SHEET_CELL,
    })),
  );

/** True when this ally has a packed sheet catalog row. */
export function contractAllyHasSheet(allyId: string): boolean {
  return (CONTRACT_ALLY_SPRITE_IDS as readonly string[]).includes(allyId);
}

/**
 * Spawn texture: the idle sheet when the scene loaded it, else the combat
 * template key the ally already uses.
 */
export function contractAllySpawnTexture(
  allyId: string,
  fallbackTextureKey: string,
  sheetLoaded = false,
): string {
  if (sheetLoaded && contractAllyHasSheet(allyId)) {
    return contractAllyClipTexture(allyId, "idle");
  }
  return fallbackTextureKey;
}

/**
 * Display size of the 96px cell so the ~60px ally figures match the hero's
 * idle south body height.
 */
export function contractAllyDisplaySize(): number {
  return playerClipPlacement("idle", "s").displayPx;
}

/**
 * Shared foot line with the hero. Ally idle south feet sit near the same
 * fraction of the 96px cell as the hero idle south pose.
 */
export function contractAllyOriginY(): number {
  const displayPx = contractAllyDisplaySize();
  const footFraction = 80 / CONTRACT_ALLY_SHEET_CELL;
  return footFraction - PLAYER_FEET_BELOW_CENTER_WU / displayPx;
}

/** Map a facing angle (radians, 0 = east) onto an 8-dir octant. */
export function contractAllyOctant(facingRad: number): PlayerDirection {
  const turn = ((facingRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const index = Math.round(turn / (Math.PI / 4)) % 8;
  return OCTANT_FROM_EAST[index]!;
}

export type ContractAllyAnimInput = {
  phase: "idle" | "windup" | "active" | "recovery";
  supportActionMs: number;
  moving: boolean;
};

/** Idle, walk, or attack from combat phase, support action, and movement. */
export function contractAllyAnimClip(
  input: ContractAllyAnimInput,
): ContractAllyAnimClip {
  if (input.phase !== "idle" || input.supportActionMs > 0) return "attack";
  if (input.moving) return "walk";
  return "idle";
}

/** Frames in one direction row, from the loaded sheet width. */
export function contractAllyClipFrameCount(
  scene: Phaser.Scene,
  allyId: string,
  clip: ContractAllyAnimClip,
): number {
  const texture = contractAllyClipTexture(allyId, clip);
  if (!scene.textures?.exists(texture)) return 0;
  const image = scene.textures.get(texture).getSourceImage() as
    | { width?: number }
    | undefined;
  if (!image || typeof image.width !== "number") return 0;
  return Math.floor(image.width / CONTRACT_ALLY_SHEET_CELL);
}

/** Clip length at the authored frame rate, using the loaded frame count. */
export function contractAllyClipDurationMs(
  scene: Phaser.Scene,
  allyId: string,
  clip: ContractAllyAnimClip,
): number {
  const frames = contractAllyClipFrameCount(scene, allyId, clip);
  if (frames <= 0) return 0;
  return (frames / CONTRACT_ALLY_ANIM_SPEC[clip].frameRate) * 1000;
}

function registerClipAnimations(
  scene: Phaser.Scene,
  allyId: ContractAllySpriteId,
  clip: ContractAllyAnimClip,
): void {
  const texture = contractAllyClipTexture(allyId, clip);
  const columns = contractAllyClipFrameCount(scene, allyId, clip);
  if (columns === 0) return;
  const spec = CONTRACT_ALLY_ANIM_SPEC[clip];
  for (const [rowIndex, dir] of CONTRACT_ALLY_DIRECTIONS.entries()) {
    const key = contractAllyAnimKey(allyId, clip, dir);
    if (scene.anims.exists(key)) continue;
    const start = rowIndex * columns;
    scene.anims.create({
      key,
      frames: scene.anims.generateFrameNumbers(texture, {
        start,
        end: start + columns - 1,
      }),
      frameRate: spec.frameRate,
      repeat: spec.loop ? -1 : 0,
    });
  }
}

/** Register idle, walk and attack for every loaded contract-ally sheet. */
export function registerContractAllySpriteSheetAnimations(
  scene: Phaser.Scene,
): void {
  for (const allyId of CONTRACT_ALLY_SPRITE_IDS) {
    for (const clip of CONTRACT_ALLY_ANIM_CLIPS) {
      registerClipAnimations(scene, allyId, clip);
    }
  }
}

/** Play a clip for the current facing. Returns false when the anim is missing. */
export function playContractAllyAnim(
  sprite: Phaser.GameObjects.Sprite,
  allyId: string,
  clip: ContractAllyAnimClip,
  dir: PlayerDirection,
): boolean {
  const key = contractAllyAnimKey(allyId, clip, dir);
  if (!sprite.scene?.anims?.exists(key)) return false;
  sprite.play(key, true);
  if (sprite.anims) sprite.anims.timeScale = 1;
  return true;
}
