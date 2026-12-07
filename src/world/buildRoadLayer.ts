import type Phaser from "phaser";
import { GROUND_TILE_SIZE, type GroundTextureKey } from "../content/assets";
import { worldDisplayPx } from "../config/worldScale";

/** Road depth: over the ground (-10) and decor (-9), under the player. */
const ROAD_LAYER_DEPTH = -8;

/** Ruts and hoof marks over the lane centre, in two-tile-tall rows. */
function layRoadTracks(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  tracksTextureKey: GroundTextureKey,
  centerX: number,
  width: number,
  topY: number,
  height: number,
  rows: number,
): void {
  for (let row = 0; row < rows; row++) {
    const tracks = scene.add
      .image(centerX, topY + row * height + height / 2, tracksTextureKey)
      .setOrigin(0.5);
    tracks.setDisplaySize(width, height);
    layer.add(tracks);
  }
}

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
  tracksTextureKey?: GroundTextureKey,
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
  const useTracks =
    cols >= 3 && !!tracksTextureKey && scene.textures.exists(tracksTextureKey);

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

  // Wheel ruts and hoof marks sit over the lane's inner columns, leaving the
  // ragged shoulders untouched. The texture is two tiles tall so its marks do
  // not repeat on every 64 px row.
  if (useTracks) {
    const innerWidth = (cols - 2) * tileSize;
    const trackHeight = worldDisplayPx(GROUND_TILE_SIZE * 2, scene.registry);
    layRoadTracks(
      scene,
      layer,
      tracksTextureKey!,
      startX + tileSize + innerWidth / 2,
      innerWidth,
      startY,
      trackHeight,
      Math.ceil((worldHalfHeight * 2) / trackHeight),
    );
  }
  return layer;
}
