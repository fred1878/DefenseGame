/**
 * The shape of the kit's boxes, taps, buttons and tiles, plus the small view
 * of the kit that its part factories may use.
 */
import type Phaser from "phaser";
import type { UiFrameName } from "../../../content/uiParts";
import type { UiIconName } from "../../icons/uiIcons";
import type { ShopSkin } from "../../theme/shopTheme";
import type { CardLabel } from "../cardLabelAtlas";
import type { TileView } from "../gearPanelView";
import type { ActionStyle } from "../shopPanelView";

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

/** Pointer x/y in game coordinates handed to a tap handler. */
export type TapPointer = { x: number; y: number };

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

/**
 * What a part factory may use of the kit. A factory takes this narrow view
 * instead of the kit class, so the two never import one another at runtime.
 */
export type KitPaint = {
  readonly scene: Phaser.Scene;
  readonly root: Phaser.GameObjects.Container;
  readonly skin: ShopSkin | undefined;
  box(x: number, y: number, w: number, h: number, style: BoxStyle): Box;
  text(x: number, y: number, str: string, o: TextOpts): Phaser.GameObjects.Text;
  label(x: number, y: number, str: string, o: TextOpts): CardLabel;
  icon(
    x: number,
    y: number,
    name: UiIconName,
    px: number,
    tint?: string,
  ): Phaser.GameObjects.Image | null;
  grain(
    x: number,
    y: number,
    w: number,
    h: number,
  ): Phaser.GameObjects.Image | null;
  setIcon(
    img: Phaser.GameObjects.Image | null,
    name: UiIconName,
    px: number,
  ): void;
  tap(
    x: number,
    y: number,
    w: number,
    h: number,
    onTap: (event?: TapEvent, pointer?: TapPointer) => void,
  ): Tap;
};
