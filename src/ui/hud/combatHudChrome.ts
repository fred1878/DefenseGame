import type Phaser from "phaser";
import {
  defensePlayAreaLayout,
  defenseTopChromeHeight,
  type SafeInsets,
} from "../layout/screenLayout";
import { addUiFrame, canAddUiFrame } from "../layout/uiFrame";

export type CombatHudChrome = {
  roots: Phaser.GameObjects.GameObject[];
  setVisible: (visible: boolean) => void;
};

const PANEL_FILL = 0x15110f;
const PANEL_ALPHA = 0.96;
const BORDER = 0x6b5532;
/**
 * Band fill kept under a frame's edge (logical px). The frame art is opaque except its
 * outer 2 source px (1 logical px at scale 0.5); 4 px stays clear of that ring and of
 * texture filtering, so the hole is always under fully opaque frame pixels.
 */
export const FRAME_FILL_RIM = 4;

type Box = { x: number; y: number; w: number; h: number };

/**
 * The band fill as rectangles: the whole box, or only a rim around the part an opaque
 * frame hides (same pixels, about 0.27 of the screen less fill every combat frame).
 */
export function bandFillBoxes(box: Box, framed: boolean): Box[] {
  const m = FRAME_FILL_RIM;
  if (!framed || box.w <= 2 * m || box.h <= 2 * m) return [box];
  const { x, y, w, h } = box;
  return [
    { x, y, w, h: m },
    { x, y: y + h - m, w, h: m },
    { x, y: y + m, w: m, h: h - 2 * m },
    { x: x + w - m, y: y + m, w: m, h: h - 2 * m },
  ];
}

/** Top/bottom screen bands behind HUD; world draws only in the middle play area. */
export function createCombatHudChrome(
  scene: Phaser.Scene,
  safe: SafeInsets,
  depth = 40,
): CombatHudChrome {
  const play = defensePlayAreaLayout(scene, safe);
  const w = scene.scale.width;
  const h = scene.scale.height;
  const topH = defenseTopChromeHeight(safe.top);
  const bottomY = play.bottomBandTop;
  const bottomH = Math.max(0, h - bottomY);

  const fill = (box: Box, framed: boolean) =>
    bandFillBoxes(box, framed).map((b) =>
      scene.add
        .rectangle(
          b.x + b.w / 2,
          b.y + b.h / 2,
          b.w,
          b.h,
          PANEL_FILL,
          PANEL_ALPHA,
        )
        .setScrollFactor(0)
        .setDepth(depth),
    );
  const topFramed = topH > 1 && canAddUiFrame(scene, "ornate");
  const bottomFramed = bottomH > 1 && canAddUiFrame(scene, "dark");
  const panels = [
    ...fill({ x: 0, y: 0, w, h: topH }, topFramed),
    ...fill({ x: 0, y: bottomY, w, h: bottomH }, bottomFramed),
  ];

  const border = scene.add
    .graphics()
    .setScrollFactor(0)
    .setDepth(depth + 1);
  border.lineStyle(2, BORDER, 1);
  if (topH > 1) {
    border.strokeRect(0.5, 0.5, w - 1, topH - 1);
  }
  /* v8 ignore next -- the bottom band is thicker than 1 px at every screen height */
  if (bottomH > 1) {
    border.strokeRect(0.5, bottomY + 0.5, w - 1, bottomH - 1);
  }
  if (bottomY > 0) {
    border.beginPath();
    border.moveTo(0, bottomY + 0.5);
    border.lineTo(w, bottomY + 0.5);
    border.strokePath();
  }

  const roots: Phaser.GameObjects.GameObject[] = [...panels, border];
  // Dark Ages frames over the vector bands (no-op without the textures, e.g. unit tests).
  const frames = [topH > 1 ? addUiFrame(scene, "ornate", 0, 0, w, topH) : null];
  /* v8 ignore next -- the bottom band is thicker than 1 px at every screen height */
  if (bottomH > 1)
    frames.push(addUiFrame(scene, "dark", 0, bottomY, w, bottomH));
  for (const f of frames) {
    if (!f) continue;
    f.setScrollFactor(0).setDepth(depth + 1);
    roots.push(f);
  }
  return {
    roots,
    setVisible: (visible) => {
      for (const root of roots) {
        (
          root as Phaser.GameObjects.GameObject & {
            setVisible: (v: boolean) => unknown;
          }
        ).setVisible(visible);
      }
    },
  };
}
