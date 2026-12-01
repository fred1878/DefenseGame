/**
 * Pieces shared by the Endless mode and Wave planner roster panels: the list
 * scrollbar + mask, scrollbar thumb layout, row selection paint and the Start
 * button enabled state.
 */
import type Phaser from "phaser";
import { PALETTE } from "../theme/uiPalette";
import { DG_THEME, hexToInt, themeInt } from "../theme/dgTheme";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { type UiPartName, uiPartKey } from "../../content/uiParts";
import { addUiFrame, hasUiPart } from "../layout/uiFrame";
import type { createTouchButton } from "../touch/touchButton";
import { setTextColor } from "../gearPanel/dgPanelKit";

/** Content card shared by the roster overlays (matches the gear/shop panels' band). */
export const ROSTER_CARD_X = 16;
export const ROSTER_CARD_W = 508;
const ROSTER_CARD_RADIUS = 14;

/**
 * Dark gothic card (fill + ornate pixel frame) behind a roster panel section:
 * the header band and the list/footer band, so these overlays read as menus from
 * the same kit as the Trader and Inventory panels.
 */
export function addRosterPanelCard(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  y: number,
  h: number,
): void {
  const g = scene.add.graphics({ x: 0, y: 0 });
  g.fillStyle(hexToInt(DG_THEME.bgPanel), 1);
  g.fillRoundedRect(ROSTER_CARD_X, y, ROSTER_CARD_W, h, ROSTER_CARD_RADIUS);
  root.add(g);
  const frame = addUiFrame(scene, "ornate", ROSTER_CARD_X, y, ROSTER_CARD_W, h);
  if (frame) root.add(frame);
}

/** Stepper art: the `tr-*` less / more buttons (24×24, recoloured Dark Ages palette). */
export type StepperGlyph = "less" | "more";
const STEPPER_PART: Record<StepperGlyph, UiPartName> = {
  less: "tr-step-less",
  more: "tr-step-more",
};

/**
 * Fantasy stepper button image, or null before the art has loaded (the caller
 * then keeps its vector button and glyph text as the fallback).
 */
export function addRosterStepperArt(
  scene: Phaser.Scene,
  x: number,
  y: number,
  glyph: StepperGlyph,
  w: number,
  h: number,
): Phaser.GameObjects.Image | null {
  const part = STEPPER_PART[glyph];
  if (!hasUiPart(scene, part)) return null;
  return scene.add.image(x, y, uiPartKey(part)).setDisplaySize(w, h);
}

export type RosterListChrome = {
  scrollTrack: Phaser.GameObjects.Rectangle;
  scrollThumb: Phaser.GameObjects.Rectangle;
  maskGraphics: Phaser.GameObjects.Graphics;
  /** Mask filter under WebGL; null under the Canvas renderer (geometry mask). */
  mask: Phaser.Filters.Mask | null;
};

/** Scroll track + thumb beside the list, and a Mask filter clipping it to the viewport. */
export function addRosterListChrome(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  listContent: Phaser.GameObjects.Container,
  area: {
    listLeft: number;
    listTop: number;
    rowW: number;
    listViewportH: number;
    maxScroll: number;
  },
): RosterListChrome {
  const { listLeft, listTop, rowW, listViewportH, maxScroll } = area;
  const trackW = scaleUiX(6);
  // Keep the track inside the panel card (narrower rosters would push it past the frame).
  const trackX = Math.min(
    (GAME.width + rowW) / 2 + scaleUiX(4) + trackW / 2,
    ROSTER_CARD_X + ROSTER_CARD_W - scaleUiX(10),
  );
  const scrollTrack = scene.add
    .rectangle(
      trackX,
      listTop + listViewportH / 2,
      trackW,
      listViewportH,
      PALETTE.zinc700,
      0.85,
    )
    .setOrigin(0.5)
    .setVisible(maxScroll > 0);
  const scrollThumb = scene.add
    .rectangle(trackX, listTop, trackW, scaleUiY(32), PALETTE.zinc500, 1)
    .setOrigin(0.5, 0)
    .setVisible(maxScroll > 0);
  root.add([scrollTrack, scrollThumb]);

  const maskGraphics = scene.make.graphics({ x: 0, y: 0 }, false);
  maskGraphics.fillStyle(PALETTE.white);
  maskGraphics.fillRect(listLeft, listTop, rowW, listViewportH);
  // Phaser 4: GeometryMask is Canvas-only (setMask is ignored under WebGL), so clip
  // the list with the Mask filter, rendered from the same viewport rectangle.
  // The Canvas renderer (AUTO fallback without WebGL) has no filter pipeline,
  // so `filters` stays null there: use the geometry mask that Canvas supports.
  listContent.enableFilters();
  const filters = listContent.filters;
  const mask = filters ? filters.internal.addMask(maskGraphics) : null;
  if (!filters) listContent.setMask(maskGraphics.createGeometryMask());
  return { scrollTrack, scrollThumb, maskGraphics, mask };
}

/** Show/hide the scrollbar and size + place its thumb for `scrollY`. */
export function layoutRosterScrollbar(
  layout: {
    listTop: number;
    listViewportH: number;
    contentHeight: number;
    maxScroll: number;
  },
  scrollY: number,
  scrollTrack: Phaser.GameObjects.Rectangle,
  scrollThumb: Phaser.GameObjects.Rectangle,
): void {
  const show = layout.maxScroll > 0;
  scrollTrack.setVisible(show);
  scrollThumb.setVisible(show);
  if (!show) return;
  const trackH = layout.listViewportH;
  const minThumb = scaleUiY(28);
  const thumbH = Math.max(
    minThumb,
    (layout.listViewportH / layout.contentHeight) * trackH,
  );
  const travel = Math.max(0, trackH - thumbH);
  const thumbY =
    layout.listTop +
    (layout.maxScroll > 0 ? (scrollY / layout.maxScroll) * travel : 0);
  scrollThumb.setDisplaySize(scrollThumb.width, thumbH);
  scrollThumb.y = thumbY;
}

/** Row background + checkbox paint for selected / unselected roster rows. */
export function paintRosterRowSelection(
  row: { bg: Phaser.GameObjects.Rectangle; check: Phaser.GameObjects.Text },
  on: boolean,
): void {
  row.bg.setFillStyle(on ? themeInt("bgSelected") : themeInt("bgSlot"));
  row.bg.setStrokeStyle(
    2,
    on ? themeInt("accentGold") : themeInt("borderIron"),
  );
  row.check.setText(on ? "☑" : "☐");
  // Cached: a reopen repaints every row, and an unchanged colour must not
  // re-rasterise (and re-upload) the label.
  setTextColor(row.check, on ? DG_THEME.accentGoldBright : DG_THEME.textMuted);
}

/** Dim and disable the Start button when nothing is selected. */
export function setRosterStartEnabled(
  startBtn: ReturnType<typeof createTouchButton> | null,
  enabled: boolean,
): void {
  const btn = startBtn?.container;
  if (!btn) return;
  btn.setAlpha(enabled ? 1 : 0.45);
  if (enabled) btn.setInteractive();
  else btn.disableInteractive();
}
