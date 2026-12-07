import type Phaser from "phaser";
import { GROUND_TILE_SIZE, type GroundTextureKey } from "../content/assets";
import { worldDisplayPx } from "../config/worldScale";

/** Road depth: over the ground (-10) and decor (-9), under the player. */
const ROAD_LAYER_DEPTH = -8;

/**
 * The night map's lane: `tilesWide` columns of road tile, centred on the field
 * and running the full height. Floor and decor still draw underneath, so decor
 * only shows outside the lane.
 *
 * With `edgeTextureKey`, the outer columns use a shoulder tile that carries
 * grass into the dirt; the right shoulder is mirrored so its grass stays on the
 * outside. The lane keeps its width, but its edges read as worn rather than
 * ruled.
 */
export function buildRoadLayer(
  scene: Phaser.Scene,
  worldHalfWidth: number,
  worldHalfHeight: number,
  roadTextureKey: GroundTextureKey,
  tilesWide: number,
  edgeTextureKey?: GroundTextureKey,
): Phaser.GameObjects.Container {
  const layer = scene.add.container(0, 0).setDepth(ROAD_LAYER_DEPTH);
  if (!scene.textures.exists(roadTextureKey)) return layer;

  const tileSize = worldDisplayPx(GROUND_TILE_SIZE, scene.registry);
  const cols = Math.max(1, Math.floor(tilesWide));
  const rows = Math.ceil((worldHalfHeight * 2) / tileSize);
  const startX = -(cols * tileSize) / 2;
  const startY = -worldHalfHeight;
  const useEdges =
    cols >= 3 && !!edgeTextureKey && scene.textures.exists(edgeTextureKey);

  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      const columnX = startX + tx * tileSize;
      if (columnX >= worldHalfWidth) continue;
      const isLeftEdge = useEdges && tx === 0;
      const isRightEdge = useEdges && tx === cols - 1;
      const key = isLeftEdge || isRightEdge ? edgeTextureKey! : roadTextureKey;
      const tile = scene.add
        .image(
          columnX + tileSize / 2,
          startY + ty * tileSize + tileSize / 2,
          key,
        )
        .setOrigin(0.5);
      if (isRightEdge) tile.setFlipX(true);
      tile.setDisplaySize(tileSize, tileSize);
      layer.add(tile);
    }
  }
  return layer;
}
