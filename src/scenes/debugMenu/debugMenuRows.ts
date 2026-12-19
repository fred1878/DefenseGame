import type Phaser from "phaser";
import { addUiFrame, hasUiPart } from "../../ui/layout/uiFrame";
import { uiPartKey } from "../../content/uiParts";
import { commitLiveDebugSettings } from "../../debug/saveDebugSettings";
import { DEBUG_TOOLTIPS } from "../../debug/debugMenuTooltips";
import {
  fullscreenAvailable,
  toggleFullscreen,
} from "../../ui/layout/fullscreen";
import { C, DEPTH, H_TOGGLE, INFO_R, W_TOGGLE } from "./debugMenuTheme";

/**
 * What a row builder needs from the menu scene. The builders take this narrow
 * context instead of the scene class, so there is no import cycle.
 */
export interface DebugMenuRowCtx {
  scene: Phaser.Scene;
  registry: Phaser.Data.DataManager;
  rowH: number;
  captureRow<T>(y: number, build: () => T): T;
  label(
    x: number,
    y: number,
    str: string,
    size: number,
    color: string,
  ): Phaser.GameObjects.Text;
  zone(x: number, y: number, w: number, h: number, onTap: () => void): void;
  infoButton(id: string, cx: number, cy: number, rowH: number): void;
}

/** Right edge of every row's controls. */
function rowRight(scene: Phaser.Scene): number {
  return scene.scale.width - 30;
}

/** Centre of a toggle's switch, and the right edge of its ON / OFF text. */
function toggleGeometry(
  right: number,
  info: boolean,
): { tx: number; stateX: number } {
  const tx = (info ? right - 2 * INFO_R - 14 : right) - W_TOGGLE / 2;
  return { tx, stateX: tx - W_TOGGLE / 2 - 10 };
}

/** Left edge of a segmented control, its width, and its first cell edge. */
function segmentedGeometry(
  right: number,
  segW: number,
  count: number,
): { totalW: number; x0: number; cellX: (i: number) => number } {
  const totalW = segW * count + 12;
  const x1 = right - 2 * INFO_R - 14;
  const x0 = x1 - totalW;
  return { totalW, x0, cellX: (i: number) => x0 + 6 + segW * i };
}

/** Gothic Pixel UI toggle (AbyssOwl); vector pill fallback. Returns a painter. */
function switchArt(
  scene: Phaser.Scene,
  cx: number,
  cy: number,
): (on: boolean) => void {
  if (hasUiPart(scene, "gp-toggle-on")) {
    const img = scene.add
      .image(cx, cy, uiPartKey("gp-toggle-off"))
      .setDisplaySize(W_TOGGLE, H_TOGGLE)
      .setScrollFactor(0)
      .setDepth(DEPTH + 1);
    return (on) =>
      img
        .setTexture(uiPartKey(on ? "gp-toggle-on" : "gp-toggle-off"))
        .setDisplaySize(W_TOGGLE, H_TOGGLE);
  }
  const g = scene.add
    .graphics()
    .setScrollFactor(0)
    .setDepth(DEPTH + 1);
  return (on) => {
    g.clear();
    g.fillStyle(on ? 0x6b5a1e : 0x2a2b26, 1).fillRoundedRect(
      cx - 34,
      cy - 16,
      68,
      32,
      16,
    );
    g.fillStyle(on ? C.goldInt : 0x6b625a, 1).fillCircle(
      on ? cx + 18 : cx - 18,
      cy,
      12,
    );
  };
}

/** One labelled on / off row; tapping anywhere left of the info button flips it. */
export function toggleRow(
  ctx: DebugMenuRowCtx,
  id: string,
  y: number,
  label: string,
  get: () => boolean,
  set: (on: boolean) => void,
): void {
  const right = rowRight(ctx.scene);
  ctx.captureRow(y, () => {
    const info = !!DEBUG_TOOLTIPS[id];
    const { tx, stateX } = toggleGeometry(right, info);
    ctx.label(30, y, label, 20, C.text).setOrigin(0, 0.5);
    const state = ctx.label(stateX, y, "", 15, C.off).setOrigin(1, 0.5);
    const sw = switchArt(ctx.scene, tx, y);
    const paint = () => {
      const on = get();
      state.setText(on ? "ON" : "OFF").setColor(on ? C.on : C.off);
      sw(on);
    };
    paint();
    ctx.zone(
      20,
      y - ctx.rowH / 2,
      (info ? right - 2 * INFO_R - 8 : right + 10) - 20,
      ctx.rowH,
      () => {
        set(!get());
        commitLiveDebugSettings(ctx.registry);
        paint();
      },
    );
    if (info) ctx.infoButton(id, right - INFO_R, y, ctx.rowH);
  });
}

/** One labelled row of equal cells; exactly one cell is the current value. */
export function segmentedRow(
  ctx: DebugMenuRowCtx,
  id: string,
  y: number,
  label: string,
  options: Array<{ label: string; value: string }>,
  get: () => string,
  set: (v: string) => void,
  segW: number,
): void {
  const right = rowRight(ctx.scene);
  ctx.captureRow(y, () => {
    ctx.label(30, y, label, 20, C.text).setOrigin(0, 0.5);
    const { totalW, x0, cellX } = segmentedGeometry(
      right,
      segW,
      options.length,
    );
    const box = addUiFrame(ctx.scene, "btn", x0, y - 17, totalW, 34);
    box?.setDepth(DEPTH).setScrollFactor(0);
    const hi = ctx.scene.add.graphics().setDepth(DEPTH).setScrollFactor(0);
    const texts = options.map((o, i) =>
      ctx.label(cellX(i) + segW / 2, y, o.label, 15, C.muted).setOrigin(0.5),
    );
    const paint = () => {
      hi.clear();
      const cur = get();
      options.forEach((o, i) => {
        const sx = cellX(i);
        if (i > 0) hi.fillStyle(0x4a4238, 1).fillRect(sx, y - 11, 1, 22);
        const on = o.value === cur;
        texts[i]!.setColor(on ? C.gold : C.muted);
        if (on) {
          hi.fillStyle(C.segOn, 1).fillRect(sx + 2, y - 12, segW - 4, 24);
          hi.lineStyle(2, C.goldInt, 1).strokeRect(
            sx + 3,
            y - 11,
            segW - 6,
            22,
          );
        }
      });
    };
    paint();
    options.forEach((o, i) => {
      ctx.zone(cellX(i), y - ctx.rowH / 2, segW, ctx.rowH, () => {
        set(o.value);
        commitLiveDebugSettings(ctx.registry);
        paint();
      });
    });
    ctx.infoButton(id, right - INFO_R, y, ctx.rowH);
  });
}

/** Fullscreen row: the button text follows the browser's fullscreen state. */
export function fullscreenRow(
  ctx: DebugMenuRowCtx,
  id: string,
  y: number,
): void {
  const scene = ctx.scene;
  const right = rowRight(scene);
  ctx.captureRow(y, () => {
    ctx.label(30, y, "Fullscreen", 20, C.text).setOrigin(0, 0.5);
    const bw = 76;
    const x0 = right - 2 * INFO_R - 14 - bw;
    const frame = addUiFrame(scene, "btn", x0, y - 17, bw, 34);
    frame?.setDepth(DEPTH).setScrollFactor(0);
    const t = ctx.label(x0 + bw / 2, y, "", 15, C.text).setOrigin(0.5);
    const paint = () => {
      if (!fullscreenAvailable(scene.scale)) t.setText("N/A");
      else t.setText(scene.scale.isFullscreen ? "Exit" : "Enter");
    };
    paint();
    scene.add
      .rectangle(x0 + bw / 2, y, bw + 10, ctx.rowH, 0x000000, 0.001)
      .setScrollFactor(0)
      .setDepth(DEPTH + 2)
      .setInteractive()
      .on("pointerup", () => {
        toggleFullscreen(scene.scale);
        paint();
      });
    ctx.infoButton(id, right - INFO_R, y, ctx.rowH);
  });
}

/** One-shot action (applies a preset; does not show ON/OFF state). */
export function actionButtonRow(
  ctx: DebugMenuRowCtx,
  id: string,
  y: number,
  label: string,
  buttonLabel: string,
  onTap: () => void,
): void {
  const right = rowRight(ctx.scene);
  ctx.captureRow(y, () => {
    const info = !!DEBUG_TOOLTIPS[id];
    ctx.label(30, y, label, 20, C.text).setOrigin(0, 0.5);
    const bw = 88;
    const x0 = (info ? right - 2 * INFO_R - 14 : right) - bw;
    const frame = addUiFrame(ctx.scene, "btnGreen", x0, y - 17, bw, 34);
    frame?.setDepth(DEPTH).setScrollFactor(0);
    ctx.label(x0 + bw / 2, y, buttonLabel, 15, C.text).setOrigin(0.5);
    ctx.zone(x0, y - ctx.rowH / 2, bw, ctx.rowH, onTap);
    if (info) ctx.infoButton(id, right - INFO_R, y, ctx.rowH);
  });
}

/** Read-only row: the seed the night's gameplay rolls come from. */
export function seedRow(ctx: DebugMenuRowCtx, y: number, seed: number): void {
  const right = rowRight(ctx.scene);
  ctx.captureRow(y, () => {
    ctx.label(30, y, "Run seed", 20, C.text).setOrigin(0, 0.5);
    ctx.label(right, y, String(seed), 15, C.muted).setOrigin(1, 0.5);
  });
}

/** Footer button with the gothic UI art, or a flat rectangle when it is missing. */
export function footerButton(
  ctx: DebugMenuRowCtx,
  x: number,
  cy: number,
  w: number,
  label: string,
  frame: "btnRed" | "btnDark",
  onTap: () => void,
): void {
  const h = 52;
  const art = addUiFrame(ctx.scene, frame, x, cy - h / 2 + 5, w, h - 5);
  if (art) art.setScrollFactor(0).setDepth(DEPTH);
  else
    ctx.scene.add
      .rectangle(
        x,
        cy - h / 2,
        w,
        h,
        frame === "btnRed" ? 0x5a1d1d : 0x2a241e,
        1,
      )
      .setOrigin(0)
      .setStrokeStyle(2, C.goldInt)
      .setScrollFactor(0)
      .setDepth(DEPTH);
  ctx.label(x + w / 2, cy + 3, label, 20, C.text).setOrigin(0.5);
  ctx.scene.add
    .rectangle(x + w / 2, cy, w, h + 8, 0x000000, 0.001)
    .setScrollFactor(0)
    .setDepth(DEPTH + 2)
    .setInteractive()
    .on("pointerup", onTap);
}
