import type Phaser from "phaser";
import { GAME } from "../../config";
import {
  defenseFieldPx,
  defenseHalfHeight,
  defenseHalfWidth,
  defenseMapArt,
  defenseObstaclePlacements,
  defenseObstacleSpriteDisplayPosition,
} from "../../config/defense";
import type { SaveGame } from "../../core/save/saveTypes";
import { DgKit } from "../../ui/gearPanel/dgPanelKit";
import { DG_THEME } from "../../ui/theme/dgTheme";
import { buildGroundDecorLayer } from "../../world/buildGroundDecorLayer";
import { buildGroundLayer } from "../../world/buildGroundLayer";
import { buildRoadLayer } from "../../world/buildRoadLayer";
import { configureDefenseObstacleArt } from "../../world/defenseObstacleSprite";
import type { FortifyLayout } from "./FortifyUi";
import { fortifyZoom } from "./fortifyGeometry";

/** Everything the scene draws the world through. */
export type FortifyWorld = {
  worldCam: Phaser.Cameras.Scene2D.Camera;
  worldLayer: Phaser.GameObjects.Layer;
  overlay: Phaser.GameObjects.Graphics;
  ghostLabel: Phaser.GameObjects.Text;
  zoom: number;
};

/**
 * Set up the scrollable night-field view under the header: the world camera
 * and its own UI camera, the ground and rock layers, the overlay and the
 * placement ghost's label.
 */
export function buildFortifyWorld(
  scene: Phaser.Scene,
  layout: FortifyLayout,
  save: SaveGame,
): FortifyWorld {
  const reg = scene.registry;
  const halfW = defenseHalfWidth(reg);
  const halfH = defenseHalfHeight(reg);

  const worldCam = scene.cameras.main;
  worldCam.setViewport(0, layout.viewportY, GAME.width, layout.viewportH);
  worldCam.setBackgroundColor(0x0c0c0e);
  const zoom = fortifyZoom(GAME.width, defenseFieldPx(reg).width);
  worldCam.setZoom(zoom);
  const uiCam = scene.cameras.add(0, 0, GAME.width, GAME.height);
  uiCam.setScroll(0, 0);

  const worldLayer = scene.add.layer();
  uiCam.ignore(worldLayer);
  const art = defenseMapArt();
  const ground = buildGroundLayer(scene, halfW, halfH, art?.floorTextureKeys);
  const decor = buildGroundDecorLayer(scene, halfW, halfH, save.night);
  worldLayer.add([ground, decor]);
  if (art?.roadTextureKeys) {
    worldLayer.add(
      buildRoadLayer(
        scene,
        halfW,
        halfH,
        art.roadTextureKeys,
        art.roadTilesWide ?? 4,
        art.roadEdgeTextureKeys,
        art.roadTracksTextureKey,
      ),
    );
  }
  for (const placement of defenseObstaclePlacements()) {
    const pos = defenseObstacleSpriteDisplayPosition(placement, reg);
    const rock = scene.add
      .image(pos.x, pos.y, placement.textureKey)
      .setDepth(2);
    configureDefenseObstacleArt(rock, placement.textureKey, reg);
    worldLayer.add(rock);
  }
  const overlay = scene.add.graphics().setDepth(20);
  worldLayer.add(overlay);
  const labelRoot = scene.add.container(0, 0).setDepth(21);
  worldLayer.add(labelRoot);
  const ghostLabel = new DgKit(scene, labelRoot)
    .text(0, 0, "", {
      size: Math.round(16 / zoom),
      bold: true,
      color: DG_THEME.textPrimary,
      originX: 0.5,
      originY: 1,
    })
    .setVisible(false);
  return { worldCam, worldLayer, overlay, ghostLabel, zoom };
}
