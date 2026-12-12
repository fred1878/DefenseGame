/**
 * The kit's action button: the shared palette's fills and frames, the shop
 * materials' struck-gold frame, and the mark / label layout under them.
 */
import type Phaser from "phaser";
import type { UiFrameName } from "../../../content/uiParts";
import type { UiIconName } from "../../icons/uiIcons";
import { DG_BUTTON_STROKE, DG_THEME } from "../../theme/dgTheme";
import type { ShopSkin } from "../../theme/shopTheme";
import type { CardLabel } from "../cardLabelAtlas";
import type { ActionStyle } from "../shopPanelView";
import type { Box, BoxStyle, Button, KitPaint } from "./kitTypes";

const BUTTON_FRAME: Record<ActionStyle, UiFrameName> = {
  buy: "btnDark",
  equip: "btnGreen",
  sell: "btnRed",
  neutral: "btn",
};

const BUTTON_FILL: Record<ActionStyle, string> = {
  buy: DG_THEME.buttonBuy,
  equip: DG_THEME.buttonEquip,
  sell: DG_THEME.buttonSell,
  neutral: DG_THEME.buttonNeutral,
};

/**
 * The mockup's struck-gold action frame (`.btn.buy, .btn.equip` border-image):
 * a near-black outer rule, a bright band, bronze, a wood line and a dark rule,
 * 10px in all, with cream studs at the corners. It is the same frame on both
 * actions, which is why their faces are dark plates rather than gold.
 */
const STRIKE_BANDS = [
  ["#1a0e04", 2],
  ["#f5d68b", 2],
  ["#b3812a", 2],
  ["#7d5412", 2],
  ["#33200e", 2],
] as const;

const STRIKE_STUDS = { color: "#fff2c0", inset: 4, size: 4 } as const;

/**
 * A filled action face in a shop material: flat fill, 2px edge, dark or light
 * ink per button kind (the mockup's gold BUY, green Buy & Equip, crimson Sell).
 */
function skinButtonFace(
  skin: ShopSkin,
  style: ActionStyle,
): { fill: string; edge: string; ink: string } {
  const faces: Record<ActionStyle, [string, string, string]> = {
    buy: [skin.btnBuy, skin.btnBuyEdge, skin.btnBuyInk],
    equip: [skin.btnEquip, skin.btnEquipEdge, skin.btnEquipInk],
    sell: [skin.btnSell, skin.btnSellEdge, skin.btnSellInk],
    neutral: [skin.btnNeutral, skin.btnNeutralEdge, skin.btnNeutralInk],
  };
  const [fill, edge, ink] = faces[style];
  return { fill, edge, ink };
}

/** Move the button box (and its tap zone) when `set` changes x / w. */
function moveButton(
  box: Box,
  btn: Button,
  o: Parameters<Button["set"]>[0],
): void {
  if (o.x === undefined && o.w === undefined) return;
  box.move(o.x ?? box.x, box.y, o.w ?? box.w, box.h);
  btn.tap.move(box.x, box.y, box.w, box.h);
}

/** A button's leading mark, and the gap it leaves before the label. */
const BUTTON_MARK = 20;
const BUTTON_MARK_GAP = 4;

/**
 * Room a button's mark and the gap after it take before its label — the width
 * the mark adds to a button, so a button sized to its own text adds this and
 * its padding and the mark still clears the edge.
 */
export function buttonMarkWidth(markPx: number = BUTTON_MARK): number {
  return markPx + BUTTON_MARK_GAP;
}

/** Mark left of the label; together they are centred as one group in `box`. */
function layoutButtonContent(
  box: Box,
  text: CardLabel,
  iconImg: Phaser.GameObjects.Image | null,
  icon: UiIconName | null,
  markPx: number,
): void {
  const labelW = text.width();
  const markW = icon && iconImg ? buttonMarkWidth(markPx) : 0;
  const cx = box.x + box.w / 2;
  text.setPosition(cx + markW / 2, box.y + box.h / 2);
  iconImg?.setPosition(
    cx - labelW / 2 - markW / 2 + markPx / 2,
    box.y + box.h / 2,
  );
}

/** Visibility / pressability pass for the box, label and icon. */
function paintButtonVisibility(
  box: Box,
  text: CardLabel,
  iconImg: Phaser.GameObjects.Image | null,
  btn: Button,
  hasIcon: boolean,
): void {
  const alpha = btn.enabled ? 1 : 0.4;
  box.g.setVisible(btn.visible).setAlpha(alpha);
  text.setVisible(btn.visible).setAlpha(alpha);
  iconImg?.setVisible(btn.visible && hasIcon).setAlpha(alpha);
  btn.tap.setEnabled(btn.visible && btn.enabled);
}

/** Filled action / header button with an optional leading icon. */
export function createButton(
  kit: KitPaint,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  style: ActionStyle,
  icon: UiIconName | null,
  onTap: () => void,
  opts: { size?: number; radius?: number; iconPx?: number } = {},
): Button {
  const radius = opts.radius ?? 12;
  const markPx = opts.iconPx ?? BUTTON_MARK;
  const skin = kit.skin;
  const paintBox = (s: ActionStyle): BoxStyle => {
    if (skin) {
      const face = skinButtonFace(skin, s);
      // BUY and BUY & EQUIP take the mockup's struck-gold frame; the sell and
      // neutral actions keep their own flat face and 2px edge.
      if (s === "buy" || s === "equip") {
        return {
          fill: face.fill,
          radius: 0,
          bands: STRIKE_BANDS,
          studs: STRIKE_STUDS,
          // The mockup's own button shadows: a 4px well inside the foot and
          // a hard 2px shadow under the frame.
          bottomBand: { color: "#000000", height: 4, alpha: 0.27 },
          drop: { color: "#000000", height: 2, alpha: 0.33 },
        };
      }
      return {
        fill: face.fill,
        stroke: face.edge,
        strokeWidth: 2,
        radius: 0,
      };
    }
    return {
      fill: BUTTON_FILL[s],
      stroke: DG_BUTTON_STROKE[s],
      strokeWidth: 1.5,
      radius,
      frame: BUTTON_FRAME[s],
    };
  };
  const ink = skin ? skinButtonFace(skin, style).ink : undefined;
  const box = kit.box(x, y, w, h, paintBox(style));
  const iconImg = kit.icon(x + w / 2, y + h / 2, icon ?? "coins", markPx, ink);
  const text = kit.label(x + w / 2, y + h / 2, label, {
    size: opts.size ?? 16,
    title: true,
    originX: 0.5,
    originY: 0.5,
    ...(ink ? { color: ink } : {}),
  });
  let curIcon = icon;
  const btn: Button = {
    box,
    label: text,
    icon: iconImg,
    tap: kit.tap(x, y, w, h, () => {
      if (btn.enabled && btn.visible) onTap();
    }),
    enabled: true,
    visible: true,
    set: (o) => {
      if (o.style) box.paint(paintBox(o.style));
      moveButton(box, btn, o);
      if (o.label !== undefined) text.setText(o.label);
      if (o.icon !== undefined) curIcon = o.icon;
      if (curIcon) kit.setIcon(iconImg, curIcon, markPx);
      if (o.enabled !== undefined) btn.enabled = o.enabled;
      if (o.visible !== undefined) btn.visible = o.visible;
      layoutButtonContent(box, text, iconImg, curIcon, markPx);
      paintButtonVisibility(box, text, iconImg, btn, !!curIcon);
    },
  };
  btn.set({});
  return btn;
}
