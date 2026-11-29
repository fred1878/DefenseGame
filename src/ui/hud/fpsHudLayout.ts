import type Phaser from "phaser";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { defenseMinimapLayout } from "./defenseMinimap";
import { TOWN_TOP_BAR_H } from "./townHudLayout";
import type { SafeInsets } from "../layout/screenLayoutCore";

/** Screen position for the FPS overlay — below minimap (Defense) or the top bar (Town). */
export function fpsDebugOverlayPosition(
  scene: Phaser.Scene,
  safe: SafeInsets,
): { x: number; y: number } {
  const margin = scaleUiX(8);
  const rightX = scene.scale.width - margin - safe.right;

  if (scene.scene.key === "Defense") {
    const mini = defenseMinimapLayout(scene, safe);
    return {
      x: mini.x + mini.width,
      y: mini.y + mini.height + scaleUiY(6),
    };
  }

  // Town (and other non-defense scenes): under the town's gothic top bar.
  return {
    x: rightX,
    y: safe.top + TOWN_TOP_BAR_H + scaleUiY(8),
  };
}
