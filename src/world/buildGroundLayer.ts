import type Phaser from "phaser";
import {
  GROUND_TILE_SIZE,
  GROUND_TILE_TEXTURE,
  type GroundTextureKey,
} from "../content/assets";
import { worldDisplayPx } from "../config/worldScale";

/** Stable per-tile hash used to pick a floor variant and rotation. */
function floorTileHash(tx: number, ty: number): number {
  let hash = (tx * 374761393 + ty * 668265263) >>> 0;
  hash = (hash ^ (hash >>> 13)) * 1274126177;
  return (hash ^ (hash >>> 16)) >>> 0;
}

export function buildGroundLayer(
  scene: Phaser.Scene,
  worldHalfWidth: number,
  worldHalfHeight: number,
  floorTextureKeys: readonly GroundTextureKey[] = [GROUND_TILE_TEXTURE],
): Phaser.GameObjects.Container {
  const tileSize = worldDisplayPx(GROUND_TILE_SIZE, scene.registry);
  const tilesX = Math.ceil((worldHalfWidth * 2) / tileSize);
  const tilesY = Math.ceil((worldHalfHeight * 2) / tileSize);
  const originX = -worldHalfWidth;
  const originY = -worldHalfHeight;
  const layer = scene.add.container(0, 0).setDepth(-10);
  const keys = floorTextureKeys.filter((key) =>
    scene.textures.exists(key),
  ) as GroundTextureKey[];

  if (keys.length === 0) {
    return layer;
  }

  for (let ty = 0; ty < tilesY; ty++) {
    for (let tx = 0; tx < tilesX; tx++) {
      const x = originX + tx * tileSize + tileSize / 2;
      const y = originY + ty * tileSize + tileSize / 2;
      const hash = floorTileHash(tx, ty);
      const key = keys[hash % keys.length]!;
      const tile = scene.add.image(x, y, key).setOrigin(0.5);
      if (keys.length > 1) {
        tile.setAngle(((hash >>> 8) & 3) * 90);
      }
      tile.setDisplaySize(tileSize, tileSize);
      layer.add(tile);
    }
  }
  return layer;
}
