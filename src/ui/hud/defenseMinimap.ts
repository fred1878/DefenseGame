import { defenseFieldTiles } from "../../config/defense";
import { themeInt } from "../theme/dgTheme";
import { PALETTE } from "../theme/uiPalette";
import type Phaser from "phaser";
import { defenseHalfHeight, defenseHalfWidth } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import type { EnemyInstance } from "../../entities/Enemy";
import type { SafeInsets, ScreenRect } from "../layout/screenLayout";
import { addUiFrame } from "../layout/uiFrame";
import { defenseTopChromeHeight } from "./defenseHudLayout";

const BORDER_COLOR = 0xb08a4a;
const BACK_FILL = 0x0c0a09;
const PLAYER_DOT = PALETTE.white;
const ENEMY_DOT = PALETTE.red500;
const MINIMAP_DEPTH = 205;

/**
 * Minimap repaint interval. Dots move a fraction of a pixel per frame on a
 * 76px-wide map, so ~10 Hz reads the same as per-frame redraws for a tenth of
 * the graphics work.
 */
export const MINIMAP_REDRAW_MS = 100;

/** A structure as the minimap draws it: world rect plus a coarse kind. */
export type MinimapStructure = {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Solid blockers read as walls, turrets in blue, traps dim. */
  kind: "wall" | "turret" | "trap";
};

const STRUCTURE_COLORS: Record<MinimapStructure["kind"], number> = {
  wall: themeInt("accentGold"),
  turret: themeInt("rarityMagic"),
  trap: themeInt("textMuted"),
};

export type DefenseMinimapLayout = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/** Top-right minimap frame — below the multi-line HUD copy, inset from safe area. */
export function defenseMinimapLayout(
  scene: Phaser.Scene,
  safe: SafeInsets,
): DefenseMinimapLayout {
  const margin = scaleUiX(12);
  const width = scaleUiX(76);
  const height = Math.round(
    width * (defenseFieldTiles().rows / defenseFieldTiles().cols),
  );
  // Just under the top status bar, whatever its height.
  return {
    x: scene.scale.width - margin - safe.right - width,
    y: defenseTopChromeHeight(safe.top) + scaleUiY(8),
    width,
    height,
  };
}

export function defenseMinimapScreenRect(
  scene: Phaser.Scene,
  safe: SafeInsets,
): ScreenRect {
  const layout = defenseMinimapLayout(scene, safe);
  return {
    x: layout.x,
    y: layout.y,
    width: layout.width,
    height: layout.height,
  };
}

export function worldToMinimapPoint(
  worldX: number,
  worldY: number,
  layout: DefenseMinimapLayout,
  registry?: Phaser.Data.DataManager,
): { x: number; y: number } {
  const halfW = defenseHalfWidth(registry);
  const halfH = defenseHalfHeight(registry);
  const fieldW = halfW * 2;
  const fieldH = halfH * 2;
  const inset = scaleUiX(4);
  const innerW = Math.max(1, layout.width - inset * 2);
  const innerH = Math.max(1, layout.height - inset * 2);
  const nx = Math.min(1, Math.max(0, (worldX + halfW) / fieldW));
  const ny = Math.min(1, Math.max(0, (worldY + halfH) / fieldH));
  return {
    x: layout.x + inset + nx * innerW,
    y: layout.y + inset + ny * innerH,
  };
}

export class DefenseMinimap {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly registry: Phaser.Data.DataManager;
  private frame: Phaser.GameObjects.NineSlice | null = null;
  private visible = true;
  private lastDrawMs = Number.NEGATIVE_INFINITY;

  constructor(
    scene: Phaser.Scene,
    registerUiDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ) {
    this.registry = scene.registry;
    this.g = scene.add.graphics().setScrollFactor(0).setDepth(MINIMAP_DEPTH);
    registerUiDraw?.(this.g);
  }

  clear(): void {
    this.g.clear();
    // Repaint on the next draw even if it lands inside the throttle window.
    this.lastDrawMs = Number.NEGATIVE_INFINITY;
  }

  destroy(): void {
    this.g.destroy();
    this.frame?.destroy();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.g.setVisible(visible);
    this.frame?.setVisible(visible);
  }

  /** Dark Ages frame around the minimap (no-op without the texture). */
  addFrame(
    scene: Phaser.Scene,
    layout: DefenseMinimapLayout,
    registerUiDraw?: (go: Phaser.GameObjects.GameObject) => void,
  ): void {
    if (this.frame) return;
    const pad = 7;
    const ns = addUiFrame(
      scene,
      "dark",
      layout.x - pad,
      layout.y - pad,
      layout.width + pad * 2,
      layout.height + pad * 2,
    );
    if (!ns) return;
    // Behind the dots: the frame's centre is an opaque dark panel.
    ns.setScrollFactor(0).setDepth(MINIMAP_DEPTH - 1);
    registerUiDraw?.(ns);
    this.frame = ns;
  }

  draw(
    layout: DefenseMinimapLayout,
    playerX: number,
    playerY: number,
    enemies: readonly EnemyInstance[],
    nowMs: number,
    structures: readonly MinimapStructure[] = [],
  ): void {
    if (!this.visible) return;
    if (nowMs - this.lastDrawMs < MINIMAP_REDRAW_MS) return;
    this.lastDrawMs = nowMs;
    this.g.clear();
    if (!this.frame) {
      this.g.fillStyle(BACK_FILL, 0.72);
      this.g.fillRect(layout.x, layout.y, layout.width, layout.height);
    }
    this.g.lineStyle(1.5, BORDER_COLOR, 1);
    this.g.strokeRect(layout.x, layout.y, layout.width, layout.height);

    for (const st of structures) {
      const a = worldToMinimapPoint(
        st.x - st.w / 2,
        st.y - st.h / 2,
        layout,
        this.registry,
      );
      const b = worldToMinimapPoint(
        st.x + st.w / 2,
        st.y + st.h / 2,
        layout,
        this.registry,
      );
      this.g.fillStyle(STRUCTURE_COLORS[st.kind], 1);
      this.g.fillRect(a.x, a.y, Math.max(2, b.x - a.x), Math.max(2, b.y - a.y));
    }

    const playerDotR = Math.max(2, scaleUiX(2.5));
    const enemyDotR = Math.max(2, scaleUiX(2));

    const pp = worldToMinimapPoint(playerX, playerY, layout, this.registry);
    this.g.fillStyle(PLAYER_DOT, 1);
    this.g.fillCircle(pp.x, pp.y, playerDotR);

    this.g.fillStyle(ENEMY_DOT, 1);
    for (const e of enemies) {
      if (!e.damageable.alive) continue;
      const pt = worldToMinimapPoint(
        e.sprite.x,
        e.sprite.y,
        layout,
        this.registry,
      );
      this.g.fillCircle(pt.x, pt.y, enemyDotR);
    }
  }
}
