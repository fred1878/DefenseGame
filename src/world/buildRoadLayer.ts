import type Phaser from "phaser";
import { GROUND_TILE_SIZE, type GroundTextureKey } from "../content/assets";
import { worldDisplayPx } from "../config/worldScale";

/** Road depth: over the ground (-10) and decor (-9), under the player. */
const ROAD_LAYER_DEPTH = -8;

/** Stable per-tile hash used to pick a road variant and its mirroring. */
function roadTileHash(tx: number, ty: number): number {
  let hash = (tx * 2246822519 + ty * 3266489917) >>> 0;
  hash = (hash ^ (hash >>> 15)) * 2654435761;
  return (hash ^ (hash >>> 13)) >>> 0;
}

type RoadTilesInput = {
  scene: Phaser.Scene;
  layer: Phaser.GameObjects.Container;
  keys: readonly GroundTextureKey[];
  edgeTextureKeys?: readonly GroundTextureKey[] | undefined;
  cols: number;
  rows: number;
  tileSize: number;
  startX: number;
  startY: number;
  worldHalfWidth: number;
};

type RoadEdge = "none" | "left" | "right";

function roadEdgeAt(tx: number, cols: number, hasEdge: boolean): RoadEdge {
  if (!hasEdge) return "none";
  if (tx === 0) return "left";
  if (tx === cols - 1) return "right";
  return "none";
}

/** Mirror the right shoulder and scatter the inner tiles' noise both ways. */
function mirrorRoadTile(
  tile: Phaser.GameObjects.Image,
  hash: number,
  edge: RoadEdge,
): void {
  if (edge !== "none") {
    if (edge === "right") tile.setFlipX(true);
    // Flip the shoulder's ragged fringe too, so its shape does not repeat.
    if (hash & 32) tile.setFlipY(true);
    return;
  }
  if (hash & 16) tile.setFlipX(true);
  if (hash & 32) tile.setFlipY(true);
}

/** Lay the lane's dirt columns, scattering variants and mirroring them. */
function layRoadTiles(input: RoadTilesInput): void {
  const {
    scene,
    layer,
    keys,
    edgeTextureKeys,
    cols,
    rows,
    tileSize,
    startX,
    startY,
    worldHalfWidth,
  } = input;
  const edgeKeys = edgeTextureKeys ?? [];
  for (let ty = 0; ty < rows; ty++) {
    for (let tx = 0; tx < cols; tx++) {
      const columnX = startX + tx * tileSize;
      if (columnX >= worldHalfWidth) continue;
      const edge = roadEdgeAt(tx, cols, edgeKeys.length > 0);
      const hash = roadTileHash(tx, ty);
      const key =
        edge === "none"
          ? keys[hash % keys.length]!
          : edgeKeys[hash % edgeKeys.length]!;
      const tile = scene.add
        .image(
          columnX + tileSize / 2,
          startY + ty * tileSize + tileSize / 2,
          key,
        )
        .setOrigin(0.5);
      mirrorRoadTile(tile, hash, edge);
      tile.setDisplaySize(tileSize, tileSize);
      layer.add(tile);
    }
  }
}

/** One full-lane overlay of ruts and hoof marks, drawn over the centre. */
function layRoadTracks(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  tracksTextureKey: GroundTextureKey,
  centerX: number,
  width: number,
  height: number,
): void {
  const tracks = scene.add.image(centerX, 0, tracksTextureKey).setOrigin(0.5);
  tracks.setDisplaySize(width, height);
  layer.add(tracks);
}

/**
 * The night map's lane: `tilesWide` columns of road tile, centred on the field
 * and running the full height. Floor and decor still draw underneath, so decor
 * only shows outside the lane.
 *
 * With `roadEdgeTextureKeys`, the outer columns scatter shoulder variants that
 * carry grass into the dirt; the right shoulder is mirrored so its grass stays
 * on the outside. The lane keeps its width, but its edges read as worn rather
 * than ruled. `roadTextureKeys` scatter the lane surface between several dirt
 * variants so the 64 px tile repeat is hard to spot; a full-lane
 * `tracksTextureKey` adds ruts that wander and fade in and out.
 */
export function buildRoadLayer(
  scene: Phaser.Scene,
  worldHalfWidth: number,
  worldHalfHeight: number,
  roadTextureKeys: readonly GroundTextureKey[],
  tilesWide: number,
  roadEdgeTextureKeys?: readonly GroundTextureKey[],
  tracksTextureKey?: GroundTextureKey,
): Phaser.GameObjects.Container {
  const layer = scene.add.container(0, 0).setDepth(ROAD_LAYER_DEPTH);
  const keys = roadTextureKeys.filter((key) => scene.textures.exists(key));
  if (keys.length === 0) return layer;

  const tileSize = worldDisplayPx(GROUND_TILE_SIZE, scene.registry);
  const cols = Math.max(1, Math.floor(tilesWide));
  const rows = Math.ceil((worldHalfHeight * 2) / tileSize);
  const startX = -(cols * tileSize) / 2;
  const startY = -worldHalfHeight;
  const edgeKeys = (roadEdgeTextureKeys ?? []).filter((key) =>
    scene.textures.exists(key),
  );
  const useEdges = cols >= 3 && edgeKeys.length > 0;
  const useTracks =
    cols >= 3 && !!tracksTextureKey && scene.textures.exists(tracksTextureKey);

  layRoadTiles({
    scene,
    layer,
    keys,
    edgeTextureKeys: useEdges ? edgeKeys : undefined,
    cols,
    rows,
    tileSize,
    startX,
    startY,
    worldHalfWidth,
  });

  // The track art is authored at the full lane size, with each pair of ruts
  // beginning and ending at its own point, so it is drawn once rather than
  // repeated every 64 px.
  if (useTracks) {
    const innerWidth = (cols - 2) * tileSize;
    layRoadTracks(
      scene,
      layer,
      tracksTextureKey!,
      startX + tileSize + innerWidth / 2,
      innerWidth,
      worldHalfHeight * 2,
    );
  }
  return layer;
}
