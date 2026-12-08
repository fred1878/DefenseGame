import type Phaser from "phaser";
import { GROUND_TILE_SIZE } from "../content/assets";
import { worldDisplayPx } from "../config/worldScale";
import type { DefenseArtOverlay, DefenseMapArtLayer } from "../config/defense";
import { buildGroundLayer } from "./buildGroundLayer";
import type { PlannedArtOverlay, PlannedArtTile } from "./mapArtPlan";
import { planMapArt } from "./mapArtPlan";

/** Scatter layers sit under decor (-9); strip/place layers over it, under the player. */
const GROUND_ART_DEPTH = -10;
const FEATURE_ART_DEPTH = -8;

export type GroundArtLayers = {
  ground: Phaser.GameObjects.Container;
  features: Phaser.GameObjects.Container;
};

/**
 * Draw a map's ordered art layers.
 *
 * `ground` (scatter layers) goes under the decor pass and `features` (strips,
 * places and their overlays) over it, preserving the old floor → decor → road
 * depth order. Without any planned floor tiles the shared floor is drawn
 * instead, so a road-only or empty layer list never leaves a blank field.
 */
export function buildGroundArtLayers(
  scene: Phaser.Scene,
  worldHalfWidth: number,
  worldHalfHeight: number,
  cols: number,
  rows: number,
  layers: readonly DefenseMapArtLayer[],
  overlays: readonly DefenseArtOverlay[] = [],
): GroundArtLayers {
  const features = scene.add.container(0, 0).setDepth(FEATURE_ART_DEPTH);
  const plan = planMapArt({
    layers,
    overlays,
    cols,
    rows,
    textureExists: (key) => scene.textures.exists(key),
  });
  const ground =
    plan.ground.length > 0
      ? scene.add.container(0, 0).setDepth(GROUND_ART_DEPTH)
      : buildGroundLayer(scene, worldHalfWidth, worldHalfHeight);

  for (const tile of plan.ground) {
    addTile(scene, ground, tile, worldHalfWidth, worldHalfHeight);
  }

  for (const item of plan.features) {
    if (item.kind === "tile") {
      addTile(scene, features, item.tile, worldHalfWidth, worldHalfHeight);
    } else {
      addOverlay(
        scene,
        features,
        item.overlay,
        worldHalfWidth,
        worldHalfHeight,
      );
    }
  }
  return { ground, features };
}

function addTile(
  scene: Phaser.Scene,
  container: Phaser.GameObjects.Container,
  tile: PlannedArtTile,
  worldHalfWidth: number,
  worldHalfHeight: number,
): void {
  const size = worldDisplayPx(GROUND_TILE_SIZE, scene.registry);
  const image = scene.add
    .image(
      -worldHalfWidth + (tile.x + 0.5) * size,
      -worldHalfHeight + (tile.y + 0.5) * size,
      tile.textureKey,
    )
    .setOrigin(0.5);
  if (tile.angle) image.setAngle(tile.angle);
  if (tile.flipX) image.setFlipX(true);
  if (tile.flipY) image.setFlipY(true);
  image.setDisplaySize(size, size);
  container.add(image);
}

function addOverlay(
  scene: Phaser.Scene,
  container: Phaser.GameObjects.Container,
  overlay: PlannedArtOverlay,
  worldHalfWidth: number,
  worldHalfHeight: number,
): void {
  const size = worldDisplayPx(GROUND_TILE_SIZE, scene.registry);
  const image = scene.add
    .image(
      -worldHalfWidth + overlay.cx * size,
      -worldHalfHeight + overlay.cy * size,
      overlay.textureKey,
    )
    .setOrigin(0.5);
  image.setDisplaySize(overlay.widthTiles * size, overlay.heightTiles * size);
  if (overlay.angle) image.setAngle(overlay.angle);
  if (overlay.flipX) image.setFlipX(true);
  if (overlay.flipY) image.setFlipY(true);
  container.add(image);
}
