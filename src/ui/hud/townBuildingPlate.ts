import Phaser from "phaser";
import { GAME } from "../../config";
import { uiPartKey } from "../../content/uiParts";
import { bindContainerPress } from "../touch/touchButton";
import { addUiFrame, layoutUiFrame } from "../layout/uiFrame";
import { rerenderTextsWhenFontReady, uiTextStyle } from "../layout/uiTextStyle";
import { uiIconFrame } from "../icons/uiIcons";
import { DG_THEME, hexToInt } from "../theme/dgTheme";

/** What a town name plate shows: name, level pips + "Lv x/y", the tap action. */
export type TownPlateInfo = {
  name: string;
  /** Upgrade / shop level (omit for buildings without levels). */
  level?: number;
  maxLevel?: number;
  action: string;
  /** Gold amount drawn after the action, behind the coin icon ("30g"). */
  cost?: string | null;
  /** Green arrow badge: the next upgrade is affordable. */
  upgradeReady?: boolean;
  /** Grey plate with a lock (empty plot). */
  locked?: boolean;
};

export type TownPlate = {
  container: Phaser.GameObjects.Container;
  update: (info: TownPlateInfo) => void;
  /**
   * Move the plate's anchor (centre x, top y). It stays clamped inside the
   * canvas horizontally, and lifted when `maxBottom` would put its box past it
   * (e.g. above the Town bottom bar on a screen with a home-indicator inset).
   */
  moveTo: (x: number, y: number, maxBottom?: number) => void;
  /** Make the plate (box + crest) a tap target. */
  makeTappable: (onTap: () => void) => void;
  /** Changes whenever what the plate draws changes (content, position, font re-render). */
  bakeKey: () => string;
  /**
   * Baked plates hide their parts (a render texture draws them); the container stays visible
   * so its hit area keeps working.
   */
  setBaked: (baked: boolean) => void;
};

const NAME_PX = 15;
const ROW_PX = 12;
/**
 * The frame's top border is 20 px deep, so the box is drawn that much taller
 * above its anchor: the name sits inside the dark body instead of on the gold
 * band, and growing upward keeps the plate's bottom (and its tap area) clear of
 * the town HUD below.
 */
const PLATE_H = 44;
const LOCKED_H = 38;
/** Extra plate height drawn above the anchor, over the building's base. */
const PLATE_GROW = 20;
/**
 * Crest centre above the anchor (its box is 40 x 20). The frame's top slice is 10 source px
 * at the plate's 2x scale and its first 6 rows are transparent, so the visible gold band
 * starts 12 px below the frame's top edge. The crest's bottom edge sinks 10 px, past the
 * band's middle, so its base is buried in the plate and reads as attached to it instead of
 * floating over the building behind it.
 */
const CREST_Y = -PLATE_GROW + 12 - 10 + 10;
/** Plate face colours from the frame art: 1 source px of inner border / body at 2x. */
const INNER_BORDER_RGB = 0x00032d;
const INNER_FILL_RGB = 0x15202f;
const PAD_X = 14;
const EDGE = 6;
const BADGE_R = 11;
/** Name/row tops inside the dark body (the frame starts at -PLATE_GROW). */
const NAME_Y = 1;
const ROW_OFFSET = 21;
const LOCKED_NAME_Y = 5;
const LOCKED_ROW_Y = 21;
/** Action cost: gap to the coin, coin size, gap to the amount. */
const COST_GAP = 6;
const COST_COIN_PX = 12;
const COST_AMOUNT_GAP = 2;

/**
 * The frame's first body row is a scalloped ribbon in the source art and the row under it
 * carries its shadow: the nine-slice stretches each of those 2 source rows to 4 screen px
 * (the body scales 9 source rows to 36 px), smearing them into uneven gold and dark patches
 * across the top. Overpaint both rows with the plate's own border and fill so the inner
 * border reads the same on all four sides.
 */
const INNER_TOP_DEPTH = 8;

const COLOR = {
  name: "#FFD75E",
  lv: "#FFF6E3",
  action: "#F2E7CE",
  lockedName: "#C6BCAB",
  lockedAction: "#B3A896",
} as const;

function outlined(
  scene: Phaser.Scene,
  px: number,
  color: string,
): Phaser.Types.GameObjects.Text.TextStyle {
  return uiTextStyle(scene, {
    fontSize: `${px}px`,
    fontStyle: "bold",
    color,
    stroke: "#0b0908",
    strokeThickness: 3,
  });
}

/** Pip size: wide meters (wall, 8 levels) use smaller gems like the mockup. */
function pipSize(max: number): { w: number; h: number; gap: number } {
  return max > 4 ? { w: 8, h: 8, gap: 2 } : { w: 10, h: 9, gap: 2 };
}

/** Width of the pips / lock / "Lv" / action row: non-empty parts with 6 px gaps. */
function plateRowWidth(widths: readonly number[]): number {
  const parts = widths.filter((w) => w > 0);
  return parts.reduce((a, b) => a + b, 0) + 6 * (parts.length - 1);
}

/** Small padlock before the hint on a locked plate (cleared when not locked). */
function drawLockIcon(
  g: Phaser.GameObjects.Graphics,
  locked: boolean,
  x: number,
  rowY: number,
): void {
  g.clear();
  if (!locked) return;
  g.fillStyle(0x8a8172, 1);
  g.fillRect(x, rowY + 5, 10, 8);
  g.lineStyle(2, 0x8a8172, 1);
  g.strokeRect(x + 2, rowY + 1, 6, 6);
}

/** Green "upgrade ready" arrow badge centred on (bx, by) (cleared when hidden). */
function drawUpgradeBadge(
  g: Phaser.GameObjects.Graphics,
  show: boolean,
  bx: number,
  by: number,
): void {
  g.clear();
  if (!show) return;
  g.fillStyle(0x6fd27f, 1);
  g.fillCircle(bx, by, BADGE_R + 1);
  g.fillStyle(0x0b2a12, 1);
  g.fillCircle(bx, by, BADGE_R);
  g.fillStyle(0x2f9e44, 1);
  g.fillCircle(bx, by, BADGE_R - 2);
  g.fillStyle(0xffffff, 1);
  g.fillTriangle(bx - 5, by + 1, bx + 5, by + 1, bx, by - 6);
  g.fillRect(bx - 2, by + 1, 4, 5);
}

/**
 * Crest name plate (Dark Ages UI plate, 2x) centred on `x` with its top at `y`. Kept inside
 * the canvas horizontally. The caller makes it interactive if it should be tappable.
 */
export function createTownPlate(
  scene: Phaser.Scene,
  x: number,
  y: number,
  info: TownPlateInfo,
  depth: number,
): TownPlate {
  const container = scene.add.container(x, y).setDepth(depth);
  let anchorX = x;
  let anchorY = y;
  /** Bottom limit for the plate box (and tap area); null = no vertical clamp. */
  let maxBottom: number | null = null;
  let frame: Phaser.GameObjects.NineSlice | null = null;
  let frameLocked: boolean | null = null;
  const crest = scene.add
    .image(0, CREST_Y, uiPartKey("da-plate-crest-top"))
    .setDisplaySize(40, 20);
  const name = scene.add.text(0, 6, "", outlined(scene, NAME_PX, COLOR.name));
  name.setOrigin(0.5, 0);
  const lv = scene.add.text(0, 0, "", outlined(scene, ROW_PX, COLOR.lv));
  lv.setOrigin(0, 0);
  const action = scene.add.text(
    0,
    0,
    "",
    outlined(scene, ROW_PX, COLOR.action),
  );
  action.setOrigin(0, 0);
  const costText = scene.add.text(
    0,
    0,
    "",
    outlined(scene, ROW_PX, COLOR.action),
  );
  costText.setOrigin(0, 0);
  const costFrame = uiIconFrame(scene, "coins", COST_COIN_PX);
  const costIcon = costFrame
    ? scene.add
        .image(0, 0, costFrame.key, costFrame.frame)
        .setDisplaySize(COST_COIN_PX, COST_COIN_PX)
        .setTint(hexToInt(DG_THEME.accentGold))
    : null;
  const pips: Phaser.GameObjects.Image[] = [];
  const lock = scene.add.graphics();
  const badge = scene.add.graphics();
  const innerTop = scene.add.graphics();
  container.add([crest, name, lv, action, lock, badge, innerTop]);
  container.add(costText);
  if (costIcon) container.add(costIcon);

  let current = info;
  let width = 0;
  let height = PLATE_H;
  let baked = false;
  let fontRenders = 0;

  const applyVisibility = (): void => {
    for (const child of container.list) {
      (child as Phaser.GameObjects.Image).setVisible(!baked);
    }
    if (!baked) {
      crest.setVisible(current.locked !== true);
      costText.setVisible(current.cost != null);
      costIcon?.setVisible(current.cost != null);
    }
  };

  const ensureFrame = (locked: boolean): void => {
    if (frame && frameLocked === locked) return;
    frame?.destroy();
    frame = addUiFrame(
      scene,
      locked ? "townPlateLocked" : "townPlate",
      0,
      0,
      1,
      1,
    );
    frameLocked = locked;
    if (frame) {
      container.addAt(frame, 0);
      // Overpaint stays above the frame and below the text.
      container.moveTo(innerTop, 1);
    }
  };

  /**
   * The frame's first body row is a scalloped ribbon in the source art, and a nine-slice
   * stretches it into uneven gold and dark patches across the top. Overpaint that row (and
   * the shadowed one under it) with the plate's own border and body colours so the inner
   * border reads the same on all four sides. Locked plates use a plain frame: nothing to do.
   */
  const paintInnerTop = (locked: boolean): void => {
    innerTop.clear();
    if (locked || !frame) return;
    innerTop.fillStyle(INNER_BORDER_RGB, 1);
    innerTop.fillRect(-width / 2 + 2, 0, width - 4, 2);
    innerTop.fillStyle(INNER_FILL_RGB, 1);
    innerTop.fillRect(-width / 2 + 4, 2, width - 8, INNER_TOP_DEPTH - 2);
  };

  /** Pips, padlock, "Lv x/y" and the action, centred on a row `rowW` wide. */
  const layoutRow = (locked: boolean, rowW: number, lvW: number): void => {
    const max = current.maxLevel ?? 0;
    const ps = pipSize(max);
    const rowY = locked ? LOCKED_ROW_Y : NAME_Y + ROW_OFFSET;
    let cx = -rowW / 2;
    drawLockIcon(lock, locked, cx, rowY);
    if (locked) cx += 16;
    for (let p = 0; p < pips.length; p++) {
      pips[p]?.setPosition(cx + p * (ps.w + ps.gap) + ps.w / 2, rowY + 6);
    }
    if (max > 0) cx += max * ps.w + (max - 1) * ps.gap + 6;
    lv.setPosition(cx, rowY);
    if (lvW > 0) cx += lvW + 6;
    action.setPosition(cx, rowY);
    if (current.cost) {
      cx += action.width + COST_GAP;
      costIcon?.setPosition(cx + COST_COIN_PX / 2, rowY + 7);
      if (costIcon) cx += COST_COIN_PX + COST_AMOUNT_GAP;
      costText.setPosition(cx, rowY);
    }
  };

  /** Upgrade badge, horizontal clamp inside the canvas and the tap area. */
  const layoutEdges = (locked: boolean): void => {
    const showBadge = current.upgradeReady === true && !locked;
    const plateTop = locked ? 0 : -PLATE_GROW;
    drawUpgradeBadge(badge, showBadge, width / 2 + BADGE_R - 2, plateTop - 3);
    const extra = showBadge ? BADGE_R * 2 : 0;
    const minX = width / 2 + EDGE;
    const maxX = GAME.width - width / 2 - EDGE - extra;
    container.setX(Math.min(Math.max(anchorX, minX), maxX));
    container.setY(
      maxBottom === null ? anchorY : Math.min(anchorY, maxBottom - height),
    );
    const top = plateTop - 16;
    const hit = container.input?.hitArea as Phaser.Geom.Rectangle | undefined;
    hit?.setTo?.(-width / 2, top, width, height - top);
  };

  /** Width the action's coin + amount add to its one part of the row. */
  const costW = (): number =>
    current.cost
      ? COST_GAP +
        (costIcon ? COST_COIN_PX + COST_AMOUNT_GAP : 0) +
        costText.width
      : 0;

  const layout = (): void => {
    const locked = current.locked === true;
    height = locked ? LOCKED_H : PLATE_H;
    const max = current.maxLevel ?? 0;
    const ps = pipSize(max);
    const pipW = max > 0 ? max * ps.w + (max - 1) * ps.gap : 0;
    const lvW = lv.text ? lv.width : 0;
    const rowW = plateRowWidth([
      pipW,
      locked ? 10 : 0,
      lvW,
      action.width + costW(),
    ]);
    width = Math.max(name.width, rowW) + PAD_X * 2;
    ensureFrame(locked);
    const frameId = locked ? "townPlateLocked" : "townPlate";
    const frameY = locked ? 0 : -PLATE_GROW;
    const frameH = height + (locked ? 0 : PLATE_GROW);
    if (frame) layoutUiFrame(frame, frameId, -width / 2, frameY, width, frameH);
    paintInnerTop(locked);
    // Inside the frame's dark body: over the gold band the name read as cut
    // where the border crossed the glyphs.
    name.setPosition(0, locked ? LOCKED_NAME_Y : NAME_Y);
    layoutRow(locked, rowW, lvW);
    layoutEdges(locked);
    applyVisibility();
  };

  const update = (next: TownPlateInfo): void => {
    current = next;
    const locked = next.locked === true;
    name.setText(next.name);
    name.setColor(locked ? COLOR.lockedName : COLOR.name);
    action.setText(next.action);
    action.setColor(locked ? COLOR.lockedAction : COLOR.action);
    costText.setText(next.cost ?? "");
    costText.setColor(locked ? COLOR.lockedAction : COLOR.action);
    const max = next.maxLevel ?? 0;
    lv.setText(max > 0 ? `Lv ${next.level ?? 0}/${max}` : "");
    for (const p of pips) p.destroy();
    pips.length = 0;
    const ps = pipSize(max);
    for (let p = 0; p < max; p++) {
      const on = p < (next.level ?? 0);
      const img = scene.add
        .image(0, 0, uiPartKey(on ? "da-gem-gold" : "da-gem-grey"))
        .setDisplaySize(ps.w, ps.h);
      pips.push(img);
      container.add(img);
    }
    layout();
  };

  update(info);
  rerenderTextsWhenFontReady(
    `700 ${NAME_PX}px "Pixelify Sans"`,
    () => [name, lv, action, costText],
    () => {
      fontRenders++;
      layout();
    },
  );

  return {
    container,
    update,
    moveTo: (nx: number, ny: number, bottomLimit?: number) => {
      anchorX = nx;
      anchorY = ny;
      maxBottom = bottomLimit ?? maxBottom;
      layout();
    },
    makeTappable: (onTap: () => void) => {
      const top = (current.locked === true ? 0 : -PLATE_GROW) - 16;
      container.setInteractive(
        new Phaser.Geom.Rectangle(-width / 2, top, width, height - top),
        Phaser.Geom.Rectangle.Contains,
      );
      bindContainerPress(scene, container, onTap);
    },
    bakeKey: () =>
      `${JSON.stringify(current)}@${container.x},${container.y}#${fontRenders}`,
    setBaked: (b: boolean) => {
      baked = b;
      applyVisibility();
    },
  };
}
