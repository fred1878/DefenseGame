/**
 * Small drawing kit for the DG Theme panels (Blacksmith / Trader / Inventory):
 * rounded boxes, text presets, tinted line icons, tap zones, buttons, item
 * tiles and the shared header. Coordinates are absolute in the 540×1200 canvas.
 */
import type Phaser from "phaser";
import { PALETTE, PALETTE_CSS } from "../theme/uiPalette";
import { DAMAGE_NUMBER_FONT_FAMILY } from "../../config/damageNumbers";
import type { UiFrameName } from "../../content/uiParts";
import { uiPartKey } from "../../content/uiParts";
import {
  addUiFrame,
  hasUiPart,
  layoutUiFrame,
  setUiFrame,
} from "../layout/uiFrame";
import { uiIconFrame, type UiIconName } from "../icons/uiIcons";
import {
  rerenderTextsWhenFontReady,
  uiTextStyle,
  UI_FONT_FAMILY,
} from "../layout/uiTextStyle";
import {
  DG_BUTTON_STROKE,
  DG_ICON_TINT,
  DG_THEME,
  DG_TITLE_FONT,
  hexToInt,
} from "../theme/dgTheme";
import type { ShopSkin } from "../theme/shopTheme";
import { grainCrop, grainTexture } from "../theme/pixelGrain";
import type { StatPart, TileView } from "./gearPanelView";
import type { ActionStyle } from "./shopPanelView";
import {
  createCardLabel,
  createLabel,
  fitText,
  fitTextShrinking,
  rememberFreshPaint,
  setTextColor,
  setTextFontStyle,
  setTextGlow,
  textLabel,
  type CardLabel,
} from "./cardLabelAtlas";

// Re-exported so the panels keep importing their text helpers from the kit.
export {
  fitText,
  fitTextShrinking,
  setTextColor,
  setTextFontStyle,
  setTextGlow,
};

export type BoxStyle = {
  fill: string;
  fillAlpha?: number;
  stroke?: string | null;
  strokeWidth?: number;
  radius?: number;
  /** Pixel-art nine-slice frame drawn over the fill (falls back to the vector box). */
  frame?: UiFrameName | null;
  /** 1px rim drawn inside the border: the shop plates' double edge. */
  rim?: string;
  /** Inset of `rim`, in px (default 2). */
  rimInset?: number;
  /** 1px rule along the top edge (the compare band's divider). */
  topRule?: string;
  /**
   * Concentric bands inset from the edge, outermost first: the mockup's struck
   * gold action frame, which a fill and a single stroke cannot give.
   */
  bands?: readonly (readonly [string, number])[];
  /** A square stud of this colour in each corner, over the bands. */
  studs?: { color: string; inset: number; size: number };
  /** A dark band along the face's foot, inside the frame (the mockup's inset). */
  bottomBand?: { color: string; height: number; alpha?: number };
  /** A hard shadow just under the box: the mockup's `0 2px 0` on its buttons. */
  drop?: { color: string; height: number; alpha?: number };
};

/**
 * Keep a material header's coin just left of its gold figure: the figure is
 * right-aligned so a long purse grows leftwards instead of walking into the
 * close button, and the panels lay it out with `shrink` (sometimes `setText`),
 * so both re-place the coin.
 */
function attachPurseCoin(
  label: CardLabel,
  coin: Phaser.GameObjects.Image | null,
  right: number,
): void {
  const place = (): void => {
    coin?.setX(right - label.width() - 9);
  };
  const setText = label.setText.bind(label);
  const shrink = label.shrink.bind(label);
  label.setText = (str: string) => {
    setText(str);
    place();
    return label;
  };
  label.shrink = (str: string, maxW: number, minPx?: number) => {
    shrink(str, maxW, minPx);
    place();
    return label;
  };
  place();
}

/**
 * A box's own face: fill, border, the action frame's bands and studs, its top
 * rule and its inner rim, all inside its rect.
 */
function paintBoxFace(
  g: Phaser.GameObjects.Graphics,
  box: { x: number; y: number; w: number; h: number },
  s: BoxStyle,
): void {
  const r = s.radius ?? 10;
  if (s.drop) {
    // Outside the rect, so it never eats into the face or its frame.
    g.fillStyle(hexToInt(s.drop.color), s.drop.alpha ?? 1);
    g.fillRect(box.x, box.y + box.h, box.w, s.drop.height);
  }
  g.fillStyle(hexToInt(s.fill), s.fillAlpha ?? 1);
  g.fillRoundedRect(box.x, box.y, box.w, box.h, r);
  if (s.stroke) {
    const sw = s.strokeWidth ?? 1;
    g.lineStyle(sw, hexToInt(s.stroke), 1);
    g.strokeRoundedRect(
      box.x + sw / 2,
      box.y + sw / 2,
      box.w - sw,
      box.h - sw,
      Math.max(0, r - sw / 2),
    );
  }
  if (s.bands) paintFrameBands(g, box, s.bands, s.studs);
  if (s.bottomBand) {
    g.fillStyle(hexToInt(s.bottomBand.color), s.bottomBand.alpha ?? 1);
    g.fillRect(
      box.x,
      box.y + box.h - s.bottomBand.height,
      box.w,
      s.bottomBand.height,
    );
  }
  if (s.topRule) {
    g.fillStyle(hexToInt(s.topRule), 1);
    g.fillRect(box.x, box.y, box.w, 1);
  }
  if (!s.rim) return;
  const inset = s.rimInset ?? 2;
  g.lineStyle(1, hexToInt(s.rim), 1);
  g.strokeRect(
    box.x + inset + 0.5,
    box.y + inset + 0.5,
    box.w - inset * 2 - 1,
    box.h - inset * 2 - 1,
  );
}

/**
 * Paint a box's inset bands (outermost first) and their corner studs: the
 * mockup's struck-gold action frame, drawn over the face inside its rect.
 */
function paintFrameBands(
  g: Phaser.GameObjects.Graphics,
  box: { x: number; y: number; w: number; h: number },
  bands: readonly (readonly [string, number])[],
  studs?: { color: string; inset: number; size: number },
): void {
  let at = 0;
  for (const [ink, width] of bands) {
    g.fillStyle(hexToInt(ink), 1);
    g.fillRect(box.x + at, box.y + at, box.w - at * 2, width);
    g.fillRect(box.x + at, box.y + box.h - at - width, box.w - at * 2, width);
    g.fillRect(box.x + at, box.y + at, width, box.h - at * 2);
    g.fillRect(box.x + box.w - at - width, box.y + at, width, box.h - at * 2);
    at += width;
  }
  if (!studs) return;
  const { color, inset, size } = studs;
  g.fillStyle(hexToInt(color), 1);
  const far = (span: number) => span - inset - size;
  for (const [sx, sy] of [
    [inset, inset],
    [far(box.w), inset],
    [inset, far(box.h)],
    [far(box.w), far(box.h)],
  ] as const) {
    g.fillRect(box.x + sx, box.y + sy, size, size);
  }
}

/**
 * A tile's material: the shop cards draw their mark on a flat disc edged in the
 * material's rim, with the icon inked in the item's rarity colour. Without one
 * the tile keeps the shared panel look (dark slot, rarity border, white rings).
 */
export type TileSkin = {
  fill: string;
  rim: string;
  /** Corner radius; `size / 2` draws a disc. */
  radius?: number;
  /** Draw the rarity wash and its inner ring (default false). */
  ring?: boolean;
  /** Tint the mark with the rarity colour instead of the panel ink. */
  rarityMark?: boolean;
  /** The item-level tag in the tile's corner (default: black wash, white ink). */
  badgeFace?: string;
  badgeInk?: string;
  badgeEdge?: string;
};

export type Box = {
  g: Phaser.GameObjects.Graphics;
  x: number;
  y: number;
  w: number;
  h: number;
  paint(style: BoxStyle): void;
  move(x: number, y: number, w?: number, h?: number): void;
};

export type TextOpts = {
  size: number;
  color?: string;
  title?: boolean;
  bold?: boolean;
  originX?: number;
  originY?: number;
  wrap?: number;
  lineSpacing?: number;
  /** Extra px between glyphs (section labels only). */
  letterSpacing?: number;
  /** Keep a canvas Text: a pixel shadow cannot be drawn from the atlas. */
  glow?: boolean;
};

export type Tap = {
  zone: Phaser.GameObjects.Rectangle;
  /** Screen-space centre for e2e tap targets. */
  center(): { x: number; y: number };
  setEnabled(on: boolean): void;
  move(x: number, y: number, w: number, h: number): void;
};

/** Pointer-event data handed to a tap handler (`stopPropagation` when present). */
export type TapEvent = { stopPropagation?: () => void };

export type Button = {
  box: Box;
  label: CardLabel;
  icon: Phaser.GameObjects.Image | null;
  tap: Tap;
  enabled: boolean;
  visible: boolean;
  set(opts: {
    label?: string;
    style?: ActionStyle;
    icon?: UiIconName | null;
    enabled?: boolean;
    visible?: boolean;
    x?: number;
    w?: number;
  }): void;
};

export type Tile = {
  box: Box;
  /** Every ring the tile draws: rarity wash, its glow, the selection rings. */
  ring: Phaser.GameObjects.Graphics;
  icon: Phaser.GameObjects.Image | null;
  /** Built the first time a view carries a badge (null while unused). */
  readonly badgeBox: Box | null;
  readonly badge: CardLabel | null;
  tap: Tap | null;
  /** `i` badge corner tap (bag cells / equipment slots); null when unused. */
  infoTap: Tap | null;
  /** Shift the tile (the detail card grows under its own title block). */
  move(x: number, y: number): void;
  show(
    view: TileView | null,
    opts?: {
      selected?: boolean;
      emptyIcon?: UiIconName | null;
      dim?: boolean;
      /** Show the `i` badge; only drawn while the tile holds something. */
      info?: boolean;
    },
  ): void;
  setVisible(on: boolean): void;
};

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

type ButtonSetOpts = Parameters<Button["set"]>[0];

/** Move the button box (and its tap zone) when `set` changes x / w. */
function moveButton(box: Box, btn: Button, o: ButtonSetOpts): void {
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

/**
 * A card / night-drop row stat line. Its runs are labels from the shared atlas
 * (canvas Texts where a scene cannot draw one), created on demand, so every
 * part of `itemKeyStatParts` gets laid out and nothing is dropped by a fixed
 * pool; the part that no longer fits keeps the start of itself that still reads
 * and ends the line with "…", so a cut line never looks like the whole item.
 */
export type StatLine = {
  /** Runs created so far (hidden ones included). */
  readonly runs: readonly CardLabel[];
  /** Hide every run (empty card slot / no item). */
  hide(): void;
  /** Place `parts` left to right from `x`, ending at `right`. */
  layout(
    parts: readonly StatPart[],
    x: number,
    y: number,
    right: number,
    baseColor: string,
  ): void;
};

/** How a card line separates its stats; a trailing one is hidden. */
const SEPARATOR = /^[\s·]+$/;

/**
 * The words of `full` the label still shows whole: a trim cuts the glyph run, so
 * the last word on screen is usually a fragment of the full one.
 */
function wholeWords(text: string, full: string): string[] {
  const shown = text.replace(/…$/, "").trimEnd().split(" ");
  const words = full.split(" ");
  let n = 0;
  while (n < shown.length && shown[n] === words[n]) n++;
  return words.slice(0, n);
}

/**
 * End the line on the stat it ran out of room for: its readable head, the value
 * and at least one whole word ("+10 Max…") but never half a word ("+10 Ma…"),
 * or a bare "…" when the room left cannot show even that — a fragment that
 * reads as nothing says less than the marker on its own.
 */
function endCut(
  runs: readonly CardLabel[],
  parts: readonly StatPart[],
  cursor: number,
  y: number,
): void {
  const t = runs[runs.length - 1]!;
  const part = parts[runs.length - 1]!;
  // No room left after the last stat: the marker follows it like a separator,
  // so it cannot be read as that stat going on.
  if (!t.obj.visible) {
    t.setText(" …").setVisible(true).setPosition(cursor, y);
    return;
  }
  const kept = wholeWords(t.text, part.text);
  if (kept.length > 1) {
    t.setText(`${kept.join(" ")}…`);
    return;
  }
  // A bare marker: take the separator's place, so the line reads "Armour …"
  // rather than "Armour · …" with a dot leading nowhere.
  const prev = runs[runs.length - 2];
  if (prev?.obj.visible && SEPARATOR.test(prev.text)) {
    prev.setVisible(false);
    t.setPosition(prev.obj.x, y);
  }
  t.setText("…");
}

/**
 * What a laid-out line does next: fill it further, finish, or mark a cut. A
 * hidden separator still has the stat it separates to come; a hidden stat is
 * the line's cut unless it was the last thing asked for.
 */
function lineStep(
  last: CardLabel | undefined,
  part: StatPart | undefined,
  more: boolean,
): "fill" | "end" | "cut" {
  // Nothing built yet: the first pass has to make a run to lay out.
  if (!last) return more ? "fill" : "end";
  if (!part) return "end";
  if (!last.obj.visible) {
    if (!SEPARATOR.test(part.text)) return "cut";
    return more ? "fill" : "end";
  }
  // Room ran out inside the stat when it does not show what it asked for.
  if (last.text !== part.text) return "cut";
  return more ? "fill" : "end";
}

/**
 * An empty stat line for one card or night-drop row. `after` is the last object
 * of the row it belongs to: runs are built on first layout, so each one is put
 * back behind whatever the panel built later instead of on top of it.
 */
export function statLine(
  kit: DgKit,
  size = 12,
  after?: Phaser.GameObjects.GameObject,
): StatLine {
  const runs: CardLabel[] = [];
  return {
    runs,
    hide: () => {
      for (const t of runs) t.setVisible(false);
    },
    layout: (parts, x, y, right, baseColor) => {
      // Built with the text, colour and weight of the part it lays out: a
      // fresh label painted in place costs no extra canvas re-render.
      const grow = (): void => {
        const part = parts[runs.length]!;
        const t = createCardLabel(kit, x, y, part.text, {
          size,
          color: part.color ?? baseColor,
          ...(part.bold ? { bold: true } : {}),
        });
        if (after) {
          const prev = runs[runs.length - 1]?.obj ?? after;
          kit.root.moveTo(t.obj, kit.root.getIndex(prev) + 1);
        }
        runs.push(t);
      };
      // One run per part until the line is full. The part it ran out of room
      // for keeps as much of itself as still reads and ends the line, so a card
      // says it holds more stats instead of quietly leaving them off.
      for (;;) {
        const cursor = layoutRuns(runs, parts, x, y, right, baseColor);
        const step = lineStep(
          runs[runs.length - 1],
          parts[runs.length - 1],
          runs.length < parts.length,
        );
        if (step === "fill") {
          grow();
          continue;
        }
        if (step === "cut") endCut(runs, parts, cursor, y);
        return;
      }
    },
  };
}

/**
 * Lay a one-line stat entry (card / night-drop row) out left to right, trimming
 * the run that no longer fits and hiding the ones after it. Plain runs fall
 * back to `baseColor`; rolled runs keep their own colour and boldness. Returns
 * the right edge of the last run it showed.
 */
export function layoutRuns(
  runs: readonly CardLabel[],
  parts: readonly StatPart[],
  x: number,
  y: number,
  right: number,
  baseColor: string,
): number {
  let px = x;
  let cut = false;
  for (let i = 0; i < runs.length; i++) {
    const t = runs[i]!;
    const part = parts[i];
    if (!part || cut || px >= right) {
      t.setVisible(false);
      continue;
    }
    t.setPosition(px, y).setVisible(true);
    t.setColor(part.color ?? baseColor);
    t.setFontStyle(part.bold ? "bold" : "normal");
    t.fit(part.text, right - px);
    px += t.width();
    // A trimmed run ends in "…", so nothing after it can fit either.
    cut = t.text !== part.text;
  }
  // Nothing may dangle at the end of the line: a separator whose stat did not
  // fit, or one left in front of a bare "…" marker — a dot leading nowhere.
  let tail = -1;
  for (let i = runs.length - 1; i >= 0; i--) {
    if (runs[i]!.obj.visible) {
      tail = i;
      break;
    }
  }
  if (tail < 0) return px;
  const last = runs[tail]!;
  if (SEPARATOR.test(last.text)) {
    last.setVisible(false);
    return px;
  }
  const before = runs[tail - 1];
  if (last.text === "…" && before?.obj.visible && SEPARATOR.test(before.text)) {
    before.setVisible(false);
    last.setPosition(before.obj.x, y);
  }
  return px;
}

/**
 * A tile's face and the rings drawn on it: the panel slot (rarity border, wash
 * and glow) or a material's flat disc with the mark inked in the item colour.
 */
function paintTileFace(
  box: Box,
  ring: Phaser.GameObjects.Graphics,
  tileSkin: TileSkin | undefined,
  view: TileView | null,
  x: number,
  y: number,
  size: number,
): void {
  const empty = view === null;
  box.paint(
    tileSkin
      ? {
          fill: tileSkin.fill,
          stroke: tileSkin.rim,
          strokeWidth: 2,
          radius: tileSkin.radius ?? 8,
        }
      : {
          fill: DG_THEME.bgSlot,
          stroke: empty ? DG_THEME.borderIron : view.color,
          strokeWidth: 2,
          radius: 8,
          frame: "slot",
        },
  );
  ring.clear();
  if (!empty && (!tileSkin || tileSkin.ring)) {
    const c = hexToInt(view.color);
    ring.fillStyle(c, 0.06);
    ring.fillRect(x + 7, y + 7, size - 14, size - 14);
    ring.lineStyle(2, c, 1);
    ring.strokeRect(x + 7, y + 7, size - 14, size - 14);
  }
  if (view?.glow) {
    const glow = hexToInt(view.color);
    ring.lineStyle(4, glow, 0.16);
    ring.strokeRoundedRect(x - 4, y - 4, size + 8, size + 8, 12);
    ring.lineStyle(2, glow, 0.45);
    ring.strokeRoundedRect(x - 1, y - 1, size + 2, size + 2, 9);
  }
}

/**
 * A tab's face: the chosen one on the lighter plate with the mockup's 3px brass
 * underline, the others on the belt itself. A material also gives each tab its
 * own 1px rule, so it reads as a plate set into the belt, not a patch of it.
 */
function paintTabFace(
  skin: ShopSkin | undefined,
  tab: Pick<TabPart, "x" | "box">,
  on: boolean,
  w: number,
): void {
  const face = on
    ? { fill: skin ? skin.tabOn : DG_THEME.accentGoldBright }
    : { fill: skin ? skin.belt : DG_THEME.bgSlot };
  tab.box.paint({
    ...face,
    fillAlpha: skin ? 1 : on ? 0.1 : 0,
    radius: 0,
    ...(skin ? { stroke: skin.tabEdge, strokeWidth: 1 } : {}),
  });
  if (!on) return;
  tab.box.g.fillStyle(
    hexToInt(skin ? skin.accent : DG_THEME.accentGoldBright),
    1,
  );
  tab.box.g.fillRect(tab.x + 1, tab.box.y + tab.box.h - 4, w - 2, 3);
}

/** The mockup's `.purse .ic`: the coin stays gold on either plate. */
const PURSE_COIN = "#e8c877";

/** The mockup's `.close`: crimson enamel, darker edge, pale gilt and ink. */
const CLOSE_FACE = "#9f1d2b";
const CLOSE_EDGE = "#7a1f2b";
const CLOSE_GILT = "#ff9c8a";
const CLOSE_INK = "#ffe6d6";

/**
 * Paint the mockup's level-belt plate on an existing box: one hard step of light
 * across the top of the face, a 1px brass rim, the dark ring inside it and a pale
 * hairline under the rim. Repaints the box, so call it after `Button.set`.
 */
export function paintLevelPlate(box: Box, plate: ShopSkin["levelPlate"]): void {
  const g = box.g;
  const { x, y, w, h } = box;
  g.clear();
  g.fillStyle(hexToInt(plate.face), 1);
  g.fillRect(x, y, w, h);
  g.fillStyle(hexToInt(plate.top), 1);
  g.fillRect(x, y, w, Math.max(2, Math.round(h * plate.step)));
  g.lineStyle(1, hexToInt(plate.edge), 1);
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  g.lineStyle(1, hexToInt(plate.inner), 1);
  g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  g.fillStyle(0xffffff, 0.15);
  g.fillRect(x + 2, y + 2, Math.max(0, w - 4), 1);
}

/**
 * The mockup's close mark: a thin ring with a heavy × inside it. Drawn from
 * primitives because the panel icon sheet's `close` is a bare cross.
 */
function drawCloseMark(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  cx: number,
  cy: number,
  size: number,
  ink: string,
): void {
  const g = scene.add.graphics({ x: 0, y: 0 });
  root.add(g);
  const color = hexToInt(ink);
  g.lineStyle(Math.max(1, size / 15), color, 1);
  g.strokeCircle(cx, cy, size * 0.33);
  g.lineStyle(Math.max(1, Math.round(size * 0.13)), color, 1);
  const arm = size * 0.2;
  g.lineBetween(cx - arm, cy - arm, cx + arm, cy + arm);
  g.lineBetween(cx - arm, cy + arm, cx + arm, cy - arm);
}

/** Every panel's header plate, and the belt row inside its foot. */
const HEADER = { x: 16, y: 20, w: 508, h: 80 } as const;
const BELT = { x: 32, y: 72, w: 476, h: 22 } as const;

/** Tab contents: a 12px mark, 7px to the name, 6px before the count. */
const TAB_ICON = 12;
const TAB_GAP = 7;
const TAB_COUNT_GAP = 6;

/** One tab of the segmented control: its plate, mark, name and count. */
type TabPart = {
  x: number;
  box: Box;
  icon: Phaser.GameObjects.Image | null;
  label: CardLabel;
  count: CardLabel;
};

/**
 * Centre a tab's mark, name and count as one group on the tab's own midline.
 * Run after the texts change: the group is measured from what it shows.
 */
function placeTabContents(tab: TabPart, w: number): void {
  const lw = tab.label.width();
  const cw = tab.count.width();
  const total = TAB_ICON + TAB_GAP + lw + (cw ? TAB_COUNT_GAP + cw : 0);
  const left = tab.x + w / 2 - total / 2;
  const mid = tab.box.y + tab.box.h / 2;
  tab.icon?.setPosition(left + TAB_ICON / 2, mid);
  tab.label.setPosition(left + TAB_ICON + TAB_GAP, mid);
  tab.count.setPosition(left + TAB_ICON + TAB_GAP + lw + TAB_COUNT_GAP, mid);
}

/** One tab of the segmented control: face, underline, label and count inks. */
function paintTab(
  skin: ShopSkin | undefined,
  tab: TabPart,
  on: boolean,
  w: number,
  count: string,
): void {
  paintTabFace(skin, tab, on, w);
  const ink = skin?.tabInk ?? DG_THEME.textSecondary;
  tab.label.setColor(on ? (skin?.tabOnInk ?? DG_THEME.accentGoldBright) : ink);
  // The count pill inverts with the tab: brass on the active face.
  tab.count.setColor(on && skin ? skin.tabCount : ink);
  tab.icon?.setAlpha(on ? 1 : 0.55);
  tab.count.setText(count);
  placeTabContents(tab, w);
}

export class DgKit {
  /** Texts drawing a web font, re-rendered once that face has loaded. */
  private readonly fontTexts: Phaser.GameObjects.Text[] = [];

  constructor(
    readonly scene: Phaser.Scene,
    readonly root: Phaser.GameObjects.Container,
    /** A shop material; undefined draws the shared DG panel palette. */
    readonly skin?: ShopSkin,
  ) {}

  box(x: number, y: number, w: number, h: number, style: BoxStyle): Box {
    const g = this.scene.add.graphics({ x: 0, y: 0 });
    this.root.add(g);
    let last = style;
    let ns: Phaser.GameObjects.NineSlice | null = null;
    let nsFrame: UiFrameName | null = null;
    const ensureFrame = (name: UiFrameName): boolean => {
      if (ns) {
        if (nsFrame !== name) setUiFrame(ns, name, box.x, box.y, box.w, box.h);
        else layoutUiFrame(ns, name, box.x, box.y, box.w, box.h);
        nsFrame = name;
        ns.setVisible(g.visible);
        return true;
      }
      ns = addUiFrame(this.scene, name, box.x, box.y, box.w, box.h);
      if (!ns) return false;
      nsFrame = name;
      const frame = ns;
      this.root.addAt(frame, this.root.getIndex(g) + 1);
      // Visibility / alpha / destroy on the box graphics carry over to its frame.
      const setVisible = g.setVisible.bind(g);
      const setAlpha = g.setAlpha.bind(g);
      const destroy = g.destroy.bind(g);
      g.setVisible = (v: boolean) => {
        frame.setVisible(v && nsFrame !== null);
        return setVisible(v);
      };
      g.setAlpha = ((a?: number) => {
        frame.setAlpha(a ?? 1);
        return setAlpha(a);
      }) as typeof g.setAlpha;
      g.destroy = (fromScene?: boolean) => {
        frame.destroy(fromScene);
        destroy(fromScene);
      };
      frame.setVisible(g.visible);
      return true;
    };
    const box: Box = {
      g,
      x,
      y,
      w,
      h,
      paint: (s) => {
        last = s;
        g.clear();
        if (s.frame && ensureFrame(s.frame)) {
          // The frame art carries its own fill and border; keep an optional tint wash.
          if (s.fillAlpha !== undefined && s.fillAlpha > 0 && s.fillAlpha < 1) {
            g.fillStyle(hexToInt(s.fill), s.fillAlpha);
            g.fillRect(box.x, box.y, box.w, box.h);
          }
          return;
        }
        if (ns) {
          nsFrame = null;
          (ns as Phaser.GameObjects.NineSlice).setVisible(false);
        }
        paintBoxFace(g, box, s);
      },
      move: (nx, ny, nw, nh) => {
        box.x = nx;
        box.y = ny;
        if (nw !== undefined) box.w = nw;
        if (nh !== undefined) box.h = nh;
        box.paint(last);
      },
    };
    box.paint(style);
    return box;
  }

  /**
   * A canvas Text: the escape hatch for what a BitmapText cannot do (wrapped
   * lines, a pixel shadow, align/stroke/font-size calls, an editable field).
   * Every other label goes through `label`, which draws from the shared atlas.
   */
  text(
    x: number,
    y: number,
    str: string,
    o: TextOpts,
  ): Phaser.GameObjects.Text {
    const style: Phaser.Types.GameObjects.Text.TextStyle = {
      fontFamily: o.title ? DG_TITLE_FONT : UI_FONT_FAMILY,
      fontSize: `${o.size}px`,
      color: o.color ?? DG_THEME.textPrimary,
      fontStyle: o.bold || o.title ? "bold" : "normal",
    };
    if (o.wrap) style.wordWrap = { width: o.wrap, useAdvancedWrap: true };
    if (o.lineSpacing !== undefined) style.lineSpacing = o.lineSpacing;
    const t = this.scene.add
      .text(x, y, str, uiTextStyle(this.scene, style))
      .setOrigin(o.originX ?? 0, o.originY ?? 0);
    this.root.add(t);
    if (o.title) this.fontTexts.push(t);
    rememberFreshPaint(t, style);
    if (o.letterSpacing) t.setLetterSpacing(o.letterSpacing);
    return t;
  }

  /**
   * The default text call: a BitmapText from the shared white atlas when the
   * scene can bake one (one texture per face/size/weight for the whole panel),
   * else the canvas Text `text` would build. `wrap` and `glow` need a canvas (a
   * wrapped line and a pixel shadow), so those always stay Texts — as do the
   * labels of a cold open, until the webfont is there to bake from.
   */
  label(x: number, y: number, str: string, o: TextOpts): CardLabel {
    if (!o.glow && !o.wrap) {
      const label = createLabel(this, x, y, str, {
        size: o.size,
        color: o.color ?? DG_THEME.textPrimary,
        ...(o.bold ? { bold: true } : {}),
        ...(o.title ? { title: true } : {}),
        ...(o.letterSpacing ? { letterSpacing: o.letterSpacing } : {}),
        ...(o.originX !== undefined ? { originX: o.originX } : {}),
        ...(o.originY !== undefined ? { originY: o.originY } : {}),
      });
      if (label) return label;
    }
    const t = this.text(x, y, str, o);
    // A fallback before the face loads must redraw itself once it arrives;
    // titles are already on the list (pushed by `text`).
    if (!o.title) this.fontTexts.push(t);
    return textLabel(t);
  }

  /**
   * Redraw the canvas Texts that need a web font once it has loaded (first open
   * on a cold cache), then run `onReady` so the panel can re-fit widths and its
   * next build can bake label atlases from the real face.
   */
  /** Texts of a sub-kit (a lazily built layer) share this hook. */
  whenTitleFontReady(onReady: () => void, also: readonly DgKit[] = []): void {
    rerenderTextsWhenFontReady(
      `700 16px "${DAMAGE_NUMBER_FONT_FAMILY}"`,
      () => [this, ...also].flatMap((k) => k.fontTexts),
      onReady,
    );
  }

  /** Centred tinted icon, or null before the icon strip has loaded. */
  icon(
    x: number,
    y: number,
    name: UiIconName,
    px: number,
    tint: string = DG_ICON_TINT,
  ): Phaser.GameObjects.Image | null {
    const f = uiIconFrame(this.scene, name, px);
    if (!f) return null;
    const img = this.scene.add
      .image(x, y, f.key, f.frame)
      .setDisplaySize(px, px)
      .setTint(hexToInt(tint));
    this.root.add(img);
    return img;
  }

  /**
   * The material's grain over a face (a tab, a chip): the mockup's 32px dither
   * tiled across it. Null on a scene that cannot bake a canvas, so a headless
   * build keeps its flat faces instead of losing them.
   */
  grain(
    x: number,
    y: number,
    w: number,
    h: number,
  ): Phaser.GameObjects.Image | null {
    const key = grainTexture(this.scene, w, h);
    if (!key) return null;
    const img = this.scene.add.image(x, y, key).setOrigin(0, 0);
    // Faces share one baked sheet: show only this face's top-left corner of it.
    const crop = grainCrop(key, w, h);
    if (crop) img.setCrop(0, 0, crop.w, crop.h);
    this.root.add(img);
    return img;
  }

  setIcon(
    img: Phaser.GameObjects.Image | null,
    name: UiIconName,
    px: number,
  ): void {
    if (!img) return;
    const f = uiIconFrame(this.scene, name, px);
    if (f) img.setTexture(f.key, f.frame).setDisplaySize(px, px);
  }

  /** Invisible hit rectangle (top-left x/y) calling `onTap` on pointerup. */
  tap(
    x: number,
    y: number,
    w: number,
    h: number,
    onTap: (event?: TapEvent) => void,
  ): Tap {
    const zone = this.scene.add
      .rectangle(x + w / 2, y + h / 2, w, h, PALETTE.black, 0.001)
      .setInteractive();
    zone.on(
      "pointerup",
      (_p: unknown, _x: unknown, _y: unknown, event?: TapEvent) => {
        if (zone.input?.enabled === false) return;
        onTap(event);
      },
    );
    this.root.add(zone);
    return {
      zone,
      center: () => ({ x: zone.x, y: zone.y }),
      setEnabled: (on) => {
        if (on) zone.setInteractive();
        else zone.disableInteractive();
      },
      move: (nx, ny, nw, nh) => {
        zone.setPosition(nx + nw / 2, ny + nh / 2);
        zone.setSize(nw, nh);
        if (zone.input?.hitArea) {
          const hit = zone.input.hitArea as Phaser.Geom.Rectangle;
          hit.width = nw;
          hit.height = nh;
        }
      },
    };
  }

  /** Filled action / header button with an optional leading icon. */
  button(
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
    const skin = this.skin;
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
    const box = this.box(x, y, w, h, paintBox(style));
    const iconImg = this.icon(
      x + w / 2,
      y + h / 2,
      icon ?? "coins",
      markPx,
      ink,
    );
    const text = this.label(x + w / 2, y + h / 2, label, {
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
      tap: this.tap(x, y, w, h, () => {
        if (btn.enabled && btn.visible) onTap();
      }),
      enabled: true,
      visible: true,
      set: (o) => {
        if (o.style) box.paint(paintBox(o.style));
        moveButton(box, btn, o);
        if (o.label !== undefined) text.setText(o.label);
        if (o.icon !== undefined) curIcon = o.icon;
        if (curIcon) this.setIcon(iconImg, curIcon, markPx);
        if (o.enabled !== undefined) btn.enabled = o.enabled;
        if (o.visible !== undefined) btn.visible = o.visible;
        layoutButtonContent(box, text, iconImg, curIcon, markPx);
        paintButtonVisibility(box, text, iconImg, btn, !!curIcon);
      },
    };
    btn.set({});
    return btn;
  }

  /**
   * Item tile: rarity border, centred icon, item-level badge, white double ring
   * when selected, and an optional `i` badge in the corner (`onInfo`).
   */
  tile(
    x0: number,
    y0: number,
    size: number,
    onTap: (() => void) | null,
    opts: { onInfo?: (() => void) | null; skin?: TileSkin } = {},
  ): Tile {
    // Mutable so the tile can be moved (and repainted) with its card.
    let x = x0;
    let y = y0;
    // The material is a property of the tile, not of the view it shows.
    const tileSkin = opts.skin;
    const box = this.box(
      x,
      y,
      size,
      size,
      tileSkin
        ? {
            fill: tileSkin.fill,
            stroke: tileSkin.rim,
            strokeWidth: 2,
            radius: tileSkin.radius ?? 8,
          }
        : {
            fill: DG_THEME.bgSlot,
            stroke: DG_THEME.borderIron,
            strokeWidth: 2,
            radius: 8,
            frame: "slot",
          },
    );
    // One Graphics for every ring the tile draws — the rarity wash, its glow
    // and the selection rings — instead of one per kind. It sits above the
    // slot's fill so the wash reads.
    const ring = this.scene.add.graphics({ x: 0, y: 0 });
    this.root.add(ring);
    const iconPx = Math.round(size * 0.56);
    const icon = this.icon(x + size / 2, y + size / 2, "sparkles", iconPx);
    // A material's level tag is square-cornered and sized to its digits; the
    // shared slot keeps the wide wash that a bag cell's level sits in.
    const bw = Math.round(size * (tileSkin ? 0.34 : 0.42));
    const bh = Math.round(size * 0.26);
    let visible = true;
    let hasBadge = false;
    let infoOn = false;
    // Most tiles never show a level badge or an info badge (empty bag cells,
    // and card tiles, which pass no `onInfo`). Built on first use: a hidden
    // Text still pays for its canvas texture and its glyph layout.
    let badgeBox: Box | null = null;
    let badge: CardLabel | null = null;
    // Where the badge belongs in draw order: with the tile's own parts, not on
    // top of whatever the panel added later (the detail card grows over the grid).
    const badgeAnchor = icon ?? ring;
    const ensureBadge = (): void => {
      if (!hasBadge || badge) return;
      // A material's tag is a flat, bordered tile in the corner, like the
      // mockup's `LV`; the shared panel keeps its black wash and round corners.
      const inset = tileSkin ? 1 : 4;
      badgeBox = this.box(
        x + size - bw - inset,
        y + size - bh - inset,
        bw,
        bh,
        {
          fill: tileSkin?.badgeFace ?? PALETTE_CSS.black,
          fillAlpha: tileSkin ? 1 : 0.7,
          ...(tileSkin?.badgeEdge
            ? { stroke: tileSkin.badgeEdge, strokeWidth: 1 }
            : {}),
          radius: tileSkin ? 0 : 4,
        },
      );
      badge = this.label(
        x + size - inset - bw / 2,
        y + size - inset - bh / 2,
        "",
        {
          size: Math.max(10, Math.round(size * 0.19)),
          bold: true,
          originX: 0.5,
          originY: 0.5,
          ...(tileSkin?.badgeInk ? { color: tileSkin.badgeInk } : {}),
        },
      );
      this.root.moveTo(badgeBox.g, this.root.getIndex(badgeAnchor) + 1);
      this.root.moveTo(badge.obj, this.root.getIndex(badgeBox.g) + 1);
    };
    // The info badge overlaps the tile's own tap area and input takes the first
    // hit zone on the list, so its zone is created before the tile's.
    const infoD = Math.max(17, Math.round(size * 0.3));
    const onInfo = opts.onInfo ?? null;
    const infoTap = onInfo
      ? this.tap(x + size - infoD - 5, y + 1, infoD + 4, infoD + 4, (event) => {
          // Sits inside the tile's own tap: only one of them should act.
          event?.stopPropagation?.();
          onInfo();
        })
      : null;
    const tap = onTap ? this.tap(x, y, size, size, onTap) : null;
    // The `i` badge sits after the tile's own taps, as it did when eager.
    const infoAnchor: Phaser.GameObjects.GameObject = tap?.zone ?? badgeAnchor;
    let infoBox: Box | null = null;
    let infoGlyph: Phaser.GameObjects.Text | null = null;
    const ensureInfo = (): void => {
      if (infoGlyph) return;
      const infoX = x + size - infoD - 3;
      const infoY = y + 3;
      infoBox = this.box(infoX, infoY, infoD, infoD, {
        fill: DG_THEME.bgPanel,
        stroke: DG_THEME.accentGold,
        strokeWidth: 1.5,
        radius: infoD / 2,
      });
      // UI font (not the pixel title font): a small title glyph turns to mush.
      infoGlyph = this.text(infoX + infoD / 2, infoY + infoD / 2, "i", {
        size: Math.max(11, Math.round(infoD * 0.62)),
        bold: true,
        color: DG_THEME.accentGoldBright,
        originX: 0.5,
        originY: 0.5,
      });
      this.root.moveTo(infoBox.g, this.root.getIndex(infoAnchor) + 1);
      this.root.moveTo(infoGlyph, this.root.getIndex(infoBox.g) + 1);
    };
    let lastView: Parameters<Tile["show"]>[0] = null;
    let lastOpts: Parameters<Tile["show"]>[1] = {};
    const paintInfo = () => {
      const on = visible && infoOn;
      if (on) ensureInfo();
      infoBox?.g.setVisible(on);
      infoGlyph?.setVisible(on);
      infoTap?.setEnabled(on);
    };
    const tile: Tile = {
      box,
      ring,
      icon,
      // Live reads: both are built on the first view that needs them.
      get badgeBox() {
        return badgeBox;
      },
      get badge() {
        return badge;
      },
      tap,
      infoTap,
      show: (view, opts = {}) => {
        lastView = view;
        lastOpts = opts;
        const empty = view === null;
        paintTileFace(box, ring, tileSkin, view, x, y, size);
        infoOn = !empty && !!opts.info;
        paintInfo();
        const iconName = view?.icon ?? opts.emptyIcon ?? "sparkles";
        this.setIcon(icon, iconName, iconPx);
        // A material draws the mark in the item's own colour, not the panel ink.
        if (tileSkin?.rarityMark && view) {
          icon?.setTint(hexToInt(view.color));
        }
        icon?.setAlpha(empty ? 0.16 : opts.dim ? 0.3 : 1);
        hasBadge = !!view?.badge;
        ensureBadge();
        badge?.setText(view?.badge ?? "");
        badgeBox?.g.setVisible(visible && hasBadge);
        badge?.setVisible(visible && hasBadge);
        // A material shows the selection on the card itself, not on the tile.
        if (opts.selected && !tileSkin) {
          ring.lineStyle(2, PALETTE.white, 1);
          ring.strokeRoundedRect(x - 3, y - 3, size + 6, size + 6, 10);
          ring.lineStyle(1, PALETTE.white, 0.7);
          ring.strokeRoundedRect(x - 7, y - 7, size + 14, size + 14, 12);
        }
      },
      move: (nx, ny) => {
        x = nx;
        y = ny;
        box.move(x, y);
        icon?.setPosition(x + size / 2, y + size / 2);
        badgeBox?.move(x + size - bw - 4, y + size - bh - 4);
        badge?.setPosition(x + size - 4 - bw / 2, y + size - 4 - bh / 2);
        const infoX = x + size - infoD - 3;
        const infoY = y + 3;
        infoBox?.move(infoX, infoY, infoD, infoD);
        infoGlyph?.setPosition(infoX + infoD / 2, infoY + infoD / 2);
        infoTap?.move(infoX - 2, infoY - 2, infoD + 4, infoD + 4);
        // The rarity wash and rings are drawn from `x`/`y`: repaint them.
        tile.show(lastView, lastOpts);
      },
      setVisible: (on) => {
        visible = on;
        box.g.setVisible(on);
        ring.setVisible(on);
        icon?.setVisible(on);
        if (hasBadge) {
          badgeBox?.g.setVisible(on);
          badge?.setVisible(on);
        }
        tap?.setEnabled(on);
        paintInfo();
      },
    };
    tile.show(null);
    return tile;
  }

  /**
   * Header emblem: a shop material takes the mockup's crest — a dark shield
   * tile, a 2px brass frame with a dark inner rule, the mark in gold — and the
   * shared DG panels keep the crimson disc in its ornate oval.
   */
  private drawEmblem(cx: number, cy: number, icon: UiIconName): void {
    if (this.skin) {
      this.box(cx - 22, cy - 22, 44, 44, {
        fill: "#3a2a16",
        radius: 0,
        bands: [
          ["#a8863f", 2],
          ["#1a120b", 2],
        ],
      });
      this.icon(cx, cy, icon, 24, "#f0d897");
      return;
    }
    const g = this.scene.add.graphics({ x: 0, y: 0 });
    g.fillStyle(0x2a211a, 1);
    g.fillEllipse(cx, cy, 34, 42);
    this.root.add(g);
    if (hasUiPart(this.scene, "gp-oval")) {
      // Gothic Pixel ornate oval ring (AbyssOwl), 50×61 source drawn 1:1.
      this.root.add(
        this.scene.add
          .image(cx, cy, uiPartKey("gp-oval"))
          .setDisplaySize(50, 61),
      );
    } else {
      g.lineStyle(2, hexToInt(DG_THEME.accentGold), 1);
      g.strokeEllipse(cx, cy, 44, 54);
    }
    const emblem = this.icon(cx, cy, icon, 26, DG_THEME.accentGoldBright);
    if (!emblem) {
      // Icon strip not loaded yet (panel opened before the town fluff): keep the
      // crest readable instead of leaving an empty ring.
      g.fillStyle(hexToInt(DG_THEME.accentGoldBright), 1);
      g.fillTriangle(cx, cy - 9, cx + 9, cy, cx - 9, cy);
      g.fillTriangle(cx, cy + 9, cx + 9, cy, cx - 9, cy);
    }
  }

  /** Header card: crimson emblem, Pixelify title, subtitle, gold pill, red enamel close (×). */
  header(
    title: string,
    onClose: () => void,
    emblem: UiIconName,
    opts: { pill?: boolean; belt?: boolean } = {},
  ): {
    title: CardLabel;
    subtitle: CardLabel;
    gold: CardLabel;
    close: Tap;
    /** The plate's foot: where a level belt's row goes (drawn with `belt`). */
    belt: { x: number; y: number; w: number; h: number };
  } {
    const skin = this.skin;
    // A shop leaves the plate's foot to its level belt, so the title row (and
    // with it the crest, the purse and the close) lifts to sit above it.
    const mid = opts.belt ? 45 : 52;
    this.box(
      HEADER.x,
      HEADER.y,
      HEADER.w,
      HEADER.h,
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
    this.drawEmblem(56, mid, emblem);
    // A shop's name carries its plate: the mockup sets it at 26px, centred on
    // the crest's line. The shared DG panels keep the quieter 17px title.
    const titlePx = skin && opts.belt ? 26 : 17;
    const titleText = this.label(
      96,
      opts.belt ? mid - titlePx / 2 : 30,
      title,
      {
        size: titlePx,
        title: true,
        ...(skin ? { color: skin.titleInk } : {}),
      },
    );
    // The belt says what the subtitle used to, so a belted header leaves it
    // empty rather than letting a caller write a second line into the belt row.
    const subtitle = this.label(97, 56, "", {
      size: 9,
      color: skin?.inkSoft ?? DG_THEME.textSecondary,
    }).setVisible(!opts.belt);
    if (opts.belt) {
      // The mockup's `.levelbar`: a dark rule across the plate's foot, with the
      // belt's own row (rank, buttons) laid out by the caller inside it.
      this.box(BELT.x, BELT.y - 4, BELT.w, 2, {
        fill: skin ? skin.plateEdge : DG_THEME.borderIron,
        radius: 0,
      });
    }
    const gold = opts.pill === false ? this.noGold() : this.goldPill(mid);
    this.closeButton(492, mid);
    // Generous hit area for the close button (touch).
    const close = this.tap(464, mid - 32, 60, 64, onClose);
    return { title: titleText, subtitle, gold, close, belt: { ...BELT } };
  }

  /** Header without a gold pill: a hidden text keeps the return shape. */
  private noGold(): CardLabel {
    return textLabel(this.text(0, 0, "", { size: 1 }).setVisible(false));
  }

  /** Current-gold pill in the header (shared by Blacksmith, Trader and Inventory). */
  private goldPill(mid: number): CardLabel {
    const skin = this.skin;
    if (!skin) {
      this.box(350, 38, 110, 44, {
        fill: DG_THEME.bgSlot,
        stroke: DG_THEME.accentGold,
        strokeWidth: 1,
        radius: 16,
        frame: "dark",
      });
      this.icon(368, 52, "coins", 14, DG_THEME.accentGold);
      return this.label(380, 52, "", {
        size: 12,
        title: true,
        color: DG_THEME.accentGoldBright,
        originY: 0.5,
      });
    }
    // The mockup's material header runs the purse bare: an 18px coin and a 20px
    // figure, no plate, right-aligned so it keeps its distance from the close.
    const right = 466;
    // The mockup inks the coin gold on both plates and only the figure follows
    // the material, so the oak's dark purse still carries a gold coin.
    const coin = this.icon(0, mid, "coins", 18, PURSE_COIN);
    const label = this.label(right, mid, "", {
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
  private closeBadge(cx: number, cy: number): void {
    const size = 34;
    const x = cx - size / 2;
    const y = cy - size / 2;
    this.box(x, y, size, size, {
      fill: CLOSE_FACE,
      stroke: CLOSE_EDGE,
      strokeWidth: 2,
      radius: 0,
    });
    this.box(x + 2, y + 2, size - 4, 1, {
      fill: CLOSE_GILT,
      fillAlpha: 0.2,
      radius: 0,
    });
    drawCloseMark(this.scene, this.root, cx, cy, 15, CLOSE_INK);
  }

  /** The close button: the shop's badge, else the plated disc or a plain frame. */
  private closeButton(cx: number, cy: number): void {
    if (this.skin) {
      this.closeBadge(cx, cy);
      return;
    }
    if (hasUiPart(this.scene, "dg-close-red")) {
      this.root.add(
        this.scene.add
          .image(cx, cy, uiPartKey("dg-close-red"))
          .setDisplaySize(36, 36),
      );
      return;
    }
    this.box(cx - 18, cy - 18, 36, 36, {
      fill: DG_THEME.buttonNeutral,
      stroke: DG_THEME.borderSteel,
      strokeWidth: 1,
      radius: 10,
      frame: "btn",
    });
    this.icon(cx, cy, "close", 20);
  }

  /**
   * Two-tab segmented control (y 110–150): caps, count pill, underrule. The
   * shared DG panels set the 9 px macrotabs; the shop screens pass a larger
   * face to sit beside their bigger slips, and the count follows a pixel under.
   */
  tabs(
    defs: { label: string; icon: UiIconName; onTap: () => void }[],
    facePx = 9,
  ): {
    set(active: number, counts: string[]): void;
    taps: Tap[];
  } {
    const countPx = facePx - 1;
    const skin = this.skin;
    this.box(
      16,
      110,
      508,
      40,
      skin
        ? {
            fill: skin.belt,
            stroke: skin.plateEdge,
            strokeWidth: 2,
            radius: 0,
            rim: skin.beltRim,
          }
        : {
            fill: DG_THEME.bgSlot,
            stroke: DG_THEME.borderIron,
            strokeWidth: 1,
            radius: 12,
            frame: "btn",
          },
    );
    const w = (508 - 8 - 4 * (defs.length - 1)) / defs.length;
    const y = 114;
    const h = 32;
    const parts = defs.map((d, i) => {
      const x = 20 + i * (w + 4);
      const box = this.box(x, y, w, h, {
        fill: skin?.belt ?? DG_THEME.bgSlot,
        radius: skin ? 0 : 9,
      });
      // The tab face's tooth, over the fill and under its own contents.
      if (skin) this.grain(x, y, w, h);
      const icon = this.icon(x, y + h / 2, d.icon, TAB_ICON);
      const label = this.label(x, y + h / 2, d.label.toUpperCase(), {
        size: facePx,
        title: true,
        originY: 0.5,
        ...(skin ? { color: skin.tabInk } : {}),
      });
      const count = this.label(x, y + h / 2, "", {
        size: countPx,
        color: skin?.tabInk ?? DG_THEME.textSecondary,
        originY: 0.5,
      });
      const tap = this.tap(x, y, w, h, d.onTap);
      const part = { x, box, icon, label, count, tap };
      // Laid out once here with the count still empty, then on every `set`.
      placeTabContents(part, w);
      return part;
    });
    return {
      taps: parts.map((p) => p.tap),
      set: (active, counts) => {
        parts.forEach((p, i) => {
          paintTab(skin, p, i === active, w, counts[i] ?? "");
        });
      },
    };
  }

  /** "‹ ›" page buttons centred on `xPrev` / `xNext` at `y` (hidden for one page). */
  pager(
    xPrev: number,
    xNext: number,
    y: number,
    onPage: (delta: number) => void,
  ): { prev: Tap; next: Tap; set(page: number, pages: number): void } {
    const part = (x: number, glyph: string, delta: number) => {
      const skin = this.skin;
      const box = this.box(
        x - 13,
        y - 10,
        26,
        20,
        skin
          ? {
              fill: skin.btnNeutral,
              stroke: skin.btnNeutralEdge,
              strokeWidth: 2,
              radius: 0,
            }
          : {
              fill: DG_THEME.buttonNeutral,
              stroke: DG_THEME.borderSteel,
              radius: 6,
              frame: "btn",
            },
      );
      const t = this.label(x, y - 1, glyph, {
        size: 12,
        bold: true,
        color: skin?.accentHi ?? DG_THEME.accentGold,
        originX: 0.5,
        originY: 0.5,
      });
      const tap = this.tap(x - 20, y - 18, 40, 36, () => onPage(delta));
      return { box, t, tap };
    };
    const prev = part(xPrev, "‹", -1);
    const next = part(xNext, "›", 1);
    return {
      prev: prev.tap,
      next: next.tap,
      set: (page, pages) => {
        const paged = pages > 1;
        for (const [p, on] of [
          [prev, page > 0],
          [next, page < pages - 1],
        ] as const) {
          p.box.g.setVisible(paged).setAlpha(on ? 1 : 0.35);
          p.t.setVisible(paged).setAlpha(on ? 1 : 0.35);
          p.tap.setEnabled(paged && on);
        }
      },
    };
  }

  /**
   * Small uppercase gold section label + optional muted right text. `facePx`
   * lifts the pair for a screen whose body text runs larger.
   */
  section(y: number, facePx = 9): { left: CardLabel; right: CardLabel } {
    return {
      left: this.label(16, y, "", {
        size: facePx,
        bold: true,
        color: this.skin?.sectInk ?? DG_THEME.accentGold,
        originY: 0.5,
        letterSpacing: 1,
      }),
      right: this.label(524, y, "", {
        size: facePx,
        color: this.skin?.inkSoft ?? DG_THEME.textSecondary,
        originX: 1,
        originY: 0.5,
      }),
    };
  }
}
