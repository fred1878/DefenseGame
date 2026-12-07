import type Phaser from "phaser";
import {
  GROUND_TILE_SIZE,
  GROUND_TILE_TEXTURE,
  type GroundTextureKey,
} from "../content/assets";
import { worldDisplayPx } from "../config/worldScale";

export function buildGroundLayer(
  scene: Phaser.Scene,
  worldHalfWidth: number,
  worldHalfHeight: number,
  floorTextureKey: GroundTextureKey = GROUND_TILE_TEXTURE,
): Phaser.GameObjects.Container {
  const tileSize = worldDisplayPx(GROUND_TILE_SIZE, scene.registry);
  const tilesX = Math.ceil((worldHalfWidth * 2) / tileSize);
  const tilesY = Math.ceil((worldHalfHeight * 2) / tileSize);
  const originX = -worldHalfWidth;
  const originY = -worldHalfHeight;
  const layer = scene.add.container(0, 0).setDepth(-10);

  if (!scene.textures.exists(floorTextureKey)) {
    return layer;
  }

  for (let ty = 0; ty < tilesY; ty++) {
    for (let tx = 0; tx < tilesX; tx++) {
      const x = originX + tx * tileSize + tileSize / 2;
      const y = originY + ty * tileSize + tileSize / 2;
      const tile = scene.add.image(x, y, floorTextureKey).setOrigin(0.5);
      tile.setDisplaySize(tileSize, tileSize);
      layer.add(tile);
    }
  }
  return layer;
}
