/**
 * The talent screen's chrome: the full-screen gradient, the shared DG frames
 * behind every band and the available-vigil pill.
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import type { UiFrameName } from "../../content/uiParts";
import type { TalentPanelPaintCtx } from "./talentPanelCtx";
import type { TalentLabel } from "./talentPanelDraw";
import { headerVigilBox, TALENT_LAYOUT as L } from "./talentPanelLayout";
import { DG } from "./talentPanelTheme";

type ChromeView = {
  chrome: Phaser.GameObjects.Graphics;
  frameLayer: Phaser.GameObjects.Container;
  /** The board frame's bottom edge. */
  boardBottom: number;
  /** The node card runs down to the attunement box when it has one. */
  showsAttunement: boolean;
  /** The available-vigil label, placed by this paint. */
  headerPill: TalentLabel;
};

/** Paint the gradient, every band's frame and the vigil pill. */
export function paintChrome(ctx: TalentPanelPaintCtx, view: ChromeView): void {
  const g = view.chrome;
  const W = GAME.width;
  g.clear();
  g.fillGradientStyle(0x1b1511, 0x1b1511, 0x0a0807, 0x0a0807, 1);
  g.fillRect(0, 0, W, GAME.height);
  ctx.clear(view.frameLayer);
  ctx.clearTaps();
  const inner = W - 2 * L.pad;
  // The shared DG frame art carries the border and fill; the vector box is
  // only the fallback for a cold texture cache.
  const panel = (
    name: UiFrameName,
    y: number,
    h: number,
    fill: number,
    stroke: number,
    r = 12,
    sw = 1,
  ) => {
    if (ctx.frame(view.frameLayer, name, L.pad, y, inner, h)) return;
    g.fillStyle(fill, 1).fillRoundedRect(L.pad, y, inner, h, r);
    g.lineStyle(sw, stroke, 1).strokeRoundedRect(L.pad, y, inner, h, r);
  };
  panel("ornate", L.headerY, L.headerH, DG.panel, DG.gold, 14, 1.5);
  panel("plate", L.stripY, L.stripH, DG.slot, DG.iron, 10, 1);
  panel(
    "dark",
    L.boardY - 8,
    view.boardBottom - L.boardY + 16,
    0x1b1511,
    DG.iron,
    14,
    1,
  );
  panel("btn", L.navY, L.navH, DG.panel, DG.iron, 12, 1);
  // The card runs down to the attunement box when there is one, so neither
  // view leaves a hole above the actions.
  const sheetBottom = view.showsAttunement
    ? L.detailY + L.detailH
    : L.attuneY + L.attuneH;
  panel(
    "dark",
    L.detailY,
    sheetBottom - L.detailY,
    DG.raised,
    DG.arcane,
    12,
    2,
  );
  if (view.showsAttunement) {
    panel("btn", L.attuneY, L.attuneH, DG.panel, DG.iron, 12, 1);
  }

  placeHeaderPill(ctx, view);
}

/** Available-vigil plate, sized to the label and clear of close. */
function placeHeaderPill(ctx: TalentPanelPaintCtx, view: ChromeView): void {
  const pill = view.headerPill;
  const box = headerVigilBox(pill.width, pill.height, GAME.width);
  pill.setPosition(box.x + box.w / 2, box.y + box.h / 2);
  if (!ctx.frame(view.frameLayer, "dark", box.x, box.y, box.w, box.h)) {
    const g = view.chrome;
    g.fillStyle(DG.slot, 1).fillRoundedRect(box.x, box.y, box.w, box.h, 10);
    g.lineStyle(1, DG.gold, 1).strokeRoundedRect(
      box.x,
      box.y,
      box.w,
      box.h,
      10,
    );
  }
}
