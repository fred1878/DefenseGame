import type Phaser from "phaser";
import {
  defenseGroundTileStep,
  defenseHalfHeight,
  defenseHalfWidth,
} from "../../config/defense";

/** Field tile under a world point (inverse of `defenseTileCenter`). Not clamped to the field. */
export function worldToFieldTile(
  worldX: number,
  worldY: number,
  registry?: Phaser.Data.DataManager,
): { tileX: number; tileY: number } {
  const step = defenseGroundTileStep(registry);
  return {
    tileX: Math.floor((worldX + defenseHalfWidth(registry)) / step),
    tileY: Math.floor((worldY + defenseHalfHeight(registry)) / step),
  };
}

/** Camera zoom that fits the field width into the viewport (capped at 1.25x). */
export function fortifyZoom(viewportW: number, fieldW: number): number {
  return Math.min(1.25, viewportW / fieldW);
}

/** Clamp the camera centre Y so the viewport never leaves the field (centres when it fits). */
export function clampFortifyCenterY(
  centerY: number,
  viewportH: number,
  zoom: number,
  halfFieldH: number,
): number {
  const halfView = viewportH / zoom / 2;
  if (halfView >= halfFieldH) return 0;
  return Math.min(
    halfFieldH - halfView,
    Math.max(-halfFieldH + halfView, centerY),
  );
}
