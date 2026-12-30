/**
 * The kit's header card: Pixelify title, subtitle, gold pill, red enamel close
 * (×), and the plate foot a level belt sits in.
 */
import { uiPartKey } from "../../../content/uiParts";
import { hasUiPart } from "../../layout/uiFrame";
import { DG_THEME } from "../../theme/dgTheme";
import { type CardLabel, textLabel } from "../cardLabelAtlas";
import {
  attachPurseCoin,
  BELT_GROWTH,
  BELT_RULE,
  CLOSE_EDGE,
  CLOSE_FACE,
  CLOSE_GILT,
  CLOSE_INK,
  drawCloseMark,
  HEADER,
  PURSE_COIN,
} from "./boxPaint";
import type { KitPaint, Tap } from "./kitTypes";

/**
 * Header card: Pixelify title, subtitle, gold pill, red enamel close (×).
 */
export function createHeader(
  kit: KitPaint,
  title: string,
  onClose: () => void,
  opts: { pill?: boolean; belt?: boolean } = {},
): {
  title: CardLabel;
  subtitle: CardLabel;
  gold: CardLabel;
  close: Tap;
  /** The plate's foot: where a level belt's row goes (drawn with `belt`). */
  belt: { x: number; y: number; w: number; h: number };
} {
  const skin = kit.skin;
  // Layout follows the canvas width, so a wider or narrower canvas keeps its
  // margins instead of clipping or floating the right-hand controls.
  const canvasW = kit.scene.scale.width;
  const plateW = canvasW - 32;
  const beltW = canvasW - 64;
  const closeCx = canvasW - 48;
  const goldRight = canvasW - 74;
  // A shop leaves the plate's foot to its level belt, so the title row (and
  // with it the purse and the close) lifts to sit above it.
  const mid = opts.belt ? 34 : 52;
  const plateH = opts.belt ? HEADER.h + BELT_GROWTH : HEADER.h;
  kit.box(
    HEADER.x,
    HEADER.y + HEADER.h - plateH,
    plateW,
    plateH,
    skin
      ? {
          fill: skin.plate,
          stroke: skin.plateEdge,
          strokeWidth: 2,
          radius: 0,
          rim: skin.plateRim,
        }
      : {
          fill: DG_THEME.bgPanel,
          stroke: DG_THEME.accentGold,
          strokeWidth: 1.5,
          radius: 14,
          frame: "ornate",
        },
  );
  // A shop's name carries its plate: the mockup sets it at 26px on the title
  // row. The shared DG panels keep the quieter 17px title.
  const titlePx = skin && opts.belt ? 26 : 17;
  const titleText = kit.label(32, opts.belt ? mid - titlePx / 2 : 30, title, {
    size: titlePx,
    title: true,
    ...(skin ? { color: skin.titleInk } : {}),
  });
  // The belt says what the subtitle used to, so a belted header leaves it
  // empty rather than letting a caller write a second line into the belt row.
  const subtitle = kit
    .label(33, 56, "", {
      size: 9,
      color: skin?.inkSoft ?? DG_THEME.textSecondary,
    })
    .setVisible(!opts.belt);
  if (opts.belt) {
    // The mockup's `.levelbar`: a dark rule across the plate's foot, with the
    // belt's own row (rank, buttons) laid out by the caller inside it.
    kit.box(32, 66 - BELT_RULE, beltW, 2, {
      fill: skin ? skin.plateEdge : DG_THEME.borderIron,
      radius: 0,
    });
  }
  const gold =
    opts.pill === false ? noGold(kit) : goldPill(kit, mid, closeCx, goldRight);
  closeButton(kit, closeCx, mid);
  // Generous hit area for the close button (touch).
  const close = kit.tap(closeCx - 28, mid - 24, 60, 48, onClose);
  return {
    title: titleText,
    subtitle,
    gold,
    close,
    belt: { x: 32, y: 66, w: beltW, h: 22 },
  };
}

/** Header without a gold pill: a hidden text keeps the return shape. */
function noGold(kit: KitPaint): CardLabel {
  return textLabel(kit.text(0, 0, "", { size: 1 }).setVisible(false));
}

/** Current-gold pill in the header (shared by Blacksmith, Trader and Inventory). */
function goldPill(
  kit: KitPaint,
  mid: number,
  closeCx: number,
  goldRight: number,
): CardLabel {
  const skin = kit.skin;
  if (!skin) {
    const pillX = closeCx - 142;
    kit.box(pillX, 38, 110, 44, {
      fill: DG_THEME.bgSlot,
      stroke: DG_THEME.accentGold,
      strokeWidth: 1,
      radius: 16,
      frame: "dark",
    });
    kit.icon(pillX + 18, 52, "coins", 14, DG_THEME.accentGold);
    return kit.label(pillX + 30, 52, "", {
      size: 12,
      title: true,
      color: DG_THEME.accentGoldBright,
      originY: 0.5,
    });
  }
  // The mockup's material header runs the purse bare: an 18px coin and a 20px
  // figure, no plate, right-aligned so it keeps its distance from the close.
  const right = goldRight;
  // The mockup inks the coin gold on both plates and only the figure follows
  // the material, so the oak's dark purse still carries a gold coin.
  const coin = kit.icon(0, mid, "coins", 18, PURSE_COIN);
  const label = kit.label(right, mid, "", {
    size: 20,
    title: true,
    color: skin.purseInk,
    originX: 1,
    originY: 0.5,
  });
  attachPurseCoin(label, coin, right);
  return label;
}

/**
 * The mockup's close: a flat crimson plate with its darker edge, a pale gilt
 * line along the top and the circled × cut into it. The shared DG panels keep
 * the plated disc, so this is the shop's own badge.
 */
function closeBadge(kit: KitPaint, cx: number, cy: number): void {
  const size = 34;
  const x = cx - size / 2;
  const y = cy - size / 2;
  kit.box(x, y, size, size, {
    fill: CLOSE_FACE,
    stroke: CLOSE_EDGE,
    strokeWidth: 2,
    radius: 0,
  });
  kit.box(x + 2, y + 2, size - 4, 1, {
    fill: CLOSE_GILT,
    fillAlpha: 0.2,
    radius: 0,
  });
  drawCloseMark(kit.scene, kit.root, cx, cy, 15, CLOSE_INK);
}

/** The close button: the shop's badge, else the plated disc or a plain frame. */
function closeButton(kit: KitPaint, cx: number, cy: number): void {
  if (kit.skin) {
    closeBadge(kit, cx, cy);
    return;
  }
  if (hasUiPart(kit.scene, "dg-close-red")) {
    kit.root.add(
      kit.scene.add
        .image(cx, cy, uiPartKey("dg-close-red"))
        .setDisplaySize(36, 36),
    );
    return;
  }
  kit.box(cx - 18, cy - 18, 36, 36, {
    fill: DG_THEME.buttonNeutral,
    stroke: DG_THEME.borderSteel,
    strokeWidth: 1,
    radius: 10,
    frame: "btn",
  });
  kit.icon(cx, cy, "close", 20);
}
