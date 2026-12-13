import type Phaser from "phaser";
import {
  structureArtKey,
  structureArtScale,
  structureBodyTexture,
} from "../content/structureAssets";
import type { NavStructureRect } from "../pathfinding/grid";
import type { StructureTypeId } from "../structures/structureTypes";
import { ensurePalisadeWallTexture } from "./palisadeWallArt";

/** A structure's sprite, or a plain placeholder box when its texture is not loaded (tests). */
export type StructureArt =
  | Phaser.GameObjects.Image
  | Phaser.GameObjects.Rectangle;

/** Sprite data key holding the footprint a body sprite was sized to. */
const FOOTPRINT_DATA = "structureFootprint";

/**
 * Stretch a body sheet to the structure's footprint, times its art scale, so
 * every tier of an engine reads at the same on-screen size.
 */
function sizeToFootprint(
  art: StructureArt,
  key: string,
  w: number,
  h: number,
): void {
  const s = structureArtScale(key);
  art.setDisplaySize(w * s, h * s);
}

/** What decides how a structure looks right now. */
export type StructureLook = {
  typeId: StructureTypeId;
  level: number;
  hp: number;
  hpMax: number;
  ruined: boolean;
  /** Palisade link mask (`palisadeLinkMasks`): which sides this wall joins. */
  connections?: number | undefined;
};

/**
 * Body sprite sized to the footprint (shared by Fortify and the night).
 * `connections` is the palisade link mask, so a wall tile with neighbours is
 * drawn from its corner / T / crossing variant (see `palisadeWallArt.ts`).
 */
export function createStructureArt(
  scene: Phaser.Scene,
  rect: NavStructureRect,
  typeId: StructureTypeId,
  level: number,
  connections = 0,
): StructureArt {
  // A linked palisade bakes its variant and returns that key; anything else is
  // just its body sprite.
  const key =
    ensurePalisadeWallTexture(scene, typeId, level, connections) ??
    structureBodyTexture(typeId, level, connections);
  if (scene.textures.exists(key)) {
    const image = scene.add.image(rect.x, rect.y, key);
    image.setData(FOOTPRINT_DATA, { w: rect.w, h: rect.h });
    sizeToFootprint(image, key, rect.w, rect.h);
    return image;
  }
  return scene.add
    .rectangle(rect.x, rect.y, rect.w, rect.h, 0x6b4f2a)
    .setStrokeStyle(2, 0x2a1d0e);
}

/**
 * Texture (ruin, cracked palisade or body) for the structure's current state.
 * Every tier has its own art, so the only tint a structure carries is a hit
 * flash, and this drops it. A placeholder ruin is dimmed.
 */
export function applyStructureLook(
  scene: Phaser.Scene,
  art: StructureArt,
  look: StructureLook,
): void {
  ensurePalisadeWallTexture(
    scene,
    look.typeId,
    look.level,
    look.connections ?? 0,
  );
  const key = structureArtKey(look);
  const textured = "setTexture" in art && scene.textures.exists(key);
  if (textured && art.texture.key !== key) {
    art.setTexture(key);
    // A new tier can carry its own art scale (the trebuchet), so re-size.
    if ("getData" in art) {
      const fp = art.getData(FOOTPRINT_DATA) as
        | { w: number; h: number }
        | undefined;
      if (fp) sizeToFootprint(art, key, fp.w, fp.h);
    }
  }
  if (look.ruined && !textured) art.setAlpha(0.35);
  if ("clearTint" in art) art.clearTint();
}
