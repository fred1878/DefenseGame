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
import type { StatPart, TileView } from "./gearPanelView";
import type { ActionStyle } from "./shopPanelView";

export type BoxStyle = {
  fill: string;
  fillAlpha?: number;
  stroke?: string | null;
  strokeWidth?: number;
  radius?: number;
  /** Pixel-art nine-slice frame drawn over the fill (falls back to the vector box). */
  frame?: UiFrameName | null;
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
  label: Phaser.GameObjects.Text;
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
  readonly badge: Phaser.GameObjects.Text | null;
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

export class DgKit {
  /** Pixelify title texts, re-rendered once the web font loads. */
  private readonly titleTexts: Phaser.GameObjects.Text[] = [];

  constructor(
    readonly scene: Phaser.Scene,
    readonly root: Phaser.GameObjects.Container,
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
        const r = s.radius ?? 10;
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
    if (o.title) this.titleTexts.push(t);
    rememberFreshPaint(t, style);
    return t;
  }

  /**
   * Redraw title texts when Pixelify Sans finishes loading (first open on a cold
   * cache), then run `onReady` so the panel can re-fit widths.
   */
  /** Title texts of a sub-kit (a lazily built layer) share this hook. */
  whenTitleFontReady(onReady: () => void, also: readonly DgKit[] = []): void {
    rerenderTextsWhenFontReady(
      `700 16px "${DAMAGE_NUMBER_FONT_FAMILY}"`,
      () => [this, ...also].flatMap((k) => k.titleTexts),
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
    opts: { size?: number; radius?: number } = {},
  ): Button {
    const radius = opts.radius ?? 12;
    const paintBox = (s: ActionStyle): BoxStyle => ({
      fill: BUTTON_FILL[s],
      stroke: DG_BUTTON_STROKE[s],
      strokeWidth: 1.5,
      radius,
      frame: BUTTON_FRAME[s],
    });
    const box = this.box(x, y, w, h, paintBox(style));
    const iconImg = this.icon(x + w / 2, y + h / 2, icon ?? "coins", 20);
    const text = this.text(x + w / 2, y + h / 2, label, {
      size: opts.size ?? 16,
      title: true,
      originX: 0.5,
      originY: 0.5,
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
        if (curIcon) this.setIcon(iconImg, curIcon, 20);
        if (o.enabled !== undefined) btn.enabled = o.enabled;
        if (o.visible !== undefined) btn.visible = o.visible;
        layoutButtonContent(box, text, iconImg, curIcon);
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
    opts: { onInfo?: (() => void) | null } = {},
  ): Tile {
    // Mutable so the tile can be moved (and repainted) with its card.
    let x = x0;
    let y = y0;
    const box = this.box(x, y, size, size, {
      fill: DG_THEME.bgSlot,
      stroke: DG_THEME.borderIron,
      strokeWidth: 2,
      radius: 8,
      frame: "slot",
    });
    // One Graphics for every ring the tile draws — the rarity wash, its glow
    // and the selection rings — instead of one per kind. It sits above the
    // slot's fill so the wash reads.
    const ring = this.scene.add.graphics({ x: 0, y: 0 });
    this.root.add(ring);
    const iconPx = Math.round(size * 0.56);
    const icon = this.icon(x + size / 2, y + size / 2, "sparkles", iconPx);
    const bw = Math.round(size * 0.42);
    const bh = Math.round(size * 0.26);
    let visible = true;
    let hasBadge = false;
    let infoOn = false;
    // Most tiles never show a level badge or an info badge (empty bag cells,
    // and card tiles, which pass no `onInfo`). Built on first use: a hidden
    // Text still pays for its canvas texture and its glyph layout.
    let badgeBox: Box | null = null;
    let badge: Phaser.GameObjects.Text | null = null;
    // Where the badge belongs in draw order: with the tile's own parts, not on
    // top of whatever the panel added later (the detail card grows over the grid).
    const badgeAnchor = icon ?? ring;
    const ensureBadge = (): void => {
      if (!hasBadge || badge) return;
      badgeBox = this.box(x + size - bw - 4, y + size - bh - 4, bw, bh, {
        fill: PALETTE_CSS.black,
        fillAlpha: 0.7,
        radius: 4,
      });
      badge = this.text(x + size - 4 - bw / 2, y + size - 4 - bh / 2, "", {
        size: Math.max(10, Math.round(size * 0.19)),
        bold: true,
        originX: 0.5,
        originY: 0.5,
      });
      this.root.moveTo(badgeBox.g, this.root.getIndex(badgeAnchor) + 1);
      this.root.moveTo(badge, this.root.getIndex(badgeBox.g) + 1);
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
        box.paint({
          fill: DG_THEME.bgSlot,
          stroke: empty ? DG_THEME.borderIron : view.color,
          strokeWidth: 2,
          radius: 8,
          frame: "slot",
        });
        ring.clear();
        if (!empty) {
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
        infoOn = !empty && !!opts.info;
        paintInfo();
        const iconName = view?.icon ?? opts.emptyIcon ?? "sparkles";
        this.setIcon(icon, iconName, iconPx);
        icon?.setAlpha(empty ? 0.16 : opts.dim ? 0.3 : 1);
        hasBadge = !!view?.badge;
        ensureBadge();
        badge?.setText(view?.badge ?? "");
        badgeBox?.g.setVisible(visible && hasBadge);
        badge?.setVisible(visible && hasBadge);
        if (opts.selected) {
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

  /** Crimson disc + gold ring + line icon (mockup header emblem). */
  private drawEmblem(cx: number, cy: number, icon: UiIconName): void {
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
    opts: { pill?: boolean } = {},
  ): {
    title: Phaser.GameObjects.Text;
    subtitle: Phaser.GameObjects.Text;
    gold: Phaser.GameObjects.Text;
    close: Tap;
  } {
    this.box(16, 20, 508, 80, {
      fill: DG_THEME.bgPanel,
      stroke: DG_THEME.accentGold,
      strokeWidth: 1.5,
      radius: 14,
      frame: "ornate",
    });
    this.drawEmblem(58, 60, emblem);
    const titleText = this.text(96, 28, title, { size: 32, title: true });
    // Secondary rather than muted: the line sits on the dark header card and
    // was reading as barely-there at 13px.
    const subtitle = this.text(97, 72, "", {
      size: 13,
      color: DG_THEME.textSecondary,
    });
    const gold = opts.pill === false ? this.noGold() : this.goldPill();
    this.closeButton(492, 60);
    // Generous hit area for the close button (touch).
    const close = this.tap(464, 28, 60, 64, onClose);
    return { title: titleText, subtitle, gold, close };
  }

  /** Header without a gold pill: a hidden text keeps the return shape. */
  private noGold(): Phaser.GameObjects.Text {
    return this.text(0, 0, "", { size: 1 }).setVisible(false);
  }

  /** Current-gold pill in the header (shared by Blacksmith, Trader and Inventory). */
  private goldPill(): Phaser.GameObjects.Text {
    this.box(350, 38, 110, 44, {
      fill: DG_THEME.bgSlot,
      stroke: DG_THEME.accentGold,
      strokeWidth: 1,
      radius: 16,
      frame: "dark",
    });
    this.icon(370, 60, "coins", 20, DG_THEME.accentGold);
    return this.text(385, 60, "", {
      size: 22,
      title: true,
      color: DG_THEME.accentGoldBright,
      originY: 0.5,
    });
  }

  /** Red enamel close (×) in a gold frame; falls back to the plain button frame. */
  private closeButton(cx: number, cy: number): void {
    if (hasUiPart(this.scene, "dg-close-red")) {
      this.root.add(
        this.scene.add
          .image(cx, cy, uiPartKey("dg-close-red"))
          .setDisplaySize(52, 52),
      );
      return;
    }
    this.box(cx - 22, cy - 20, 44, 40, {
      fill: DG_THEME.buttonNeutral,
      stroke: DG_THEME.borderSteel,
      strokeWidth: 1,
      radius: 10,
      frame: "btn",
    });
    this.icon(cx, cy, "close", 20);
  }

  /** Two-tab segmented control (y 112–162). */
  tabs(defs: { label: string; icon: UiIconName; onTap: () => void }[]): {
    set(active: number, counts: string[]): void;
    taps: Tap[];
  } {
    this.box(16, 112, 508, 50, {
      fill: DG_THEME.bgSlot,
      stroke: DG_THEME.borderIron,
      strokeWidth: 1,
      radius: 12,
      frame: "btn",
    });
    const w = (508 - 8 - 4 * (defs.length - 1)) / defs.length;
    const parts = defs.map((d, i) => {
      const x = 20 + i * (w + 4);
      const box = this.box(x, 116, w, 42, { fill: DG_THEME.bgSlot, radius: 9 });
      const icon = this.icon(x + w / 2 - 40, 137, d.icon, 18);
      const label = this.text(x + w / 2 - 26, 137, d.label, {
        size: 16,
        title: true,
        originY: 0.5,
      });
      const count = this.text(x + w / 2, 138, "", {
        size: 12,
        color: DG_THEME.textSecondary,
        originY: 0.5,
      });
      const tap = this.tap(x, 116, w, 42, d.onTap);
      return { x, box, icon, label, count, tap };
    });
    return {
      taps: parts.map((p) => p.tap),
      set: (active, counts) => {
        parts.forEach((p, i) => {
          const on = i === active;
          p.box.paint(
            on
              ? { fill: DG_THEME.accentGoldBright, fillAlpha: 0.1, radius: 0 }
              : { fill: DG_THEME.bgSlot, fillAlpha: 0, radius: 0 },
          );
          // Active tab: gold underline (mockup `.tab.active`).
          if (on) {
            p.box.g.fillStyle(hexToInt(DG_THEME.accentGoldBright), 1);
            p.box.g.fillRect(p.x, 156, w, 2);
          }
          setTextColor(
            p.label,
            on ? DG_THEME.accentGoldBright : DG_THEME.textSecondary,
          );
          p.icon?.setAlpha(on ? 1 : 0.55);
          p.count.setText(counts[i] ?? "");
          // Centre icon + label + count as one group.
          const lw = p.label.width || 0;
          const cw = p.count.width || 0;
          const total = 26 + lw + (cw ? 8 + cw : 0);
          const left = p.x + w / 2 - total / 2;
          p.icon?.setPosition(left + 9, 137);
          p.label.setPosition(left + 26, 137);
          p.count.setPosition(left + 26 + lw + 8, 138);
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
      const box = this.box(x - 18, y - 13, 36, 26, {
        fill: DG_THEME.buttonNeutral,
        stroke: DG_THEME.borderSteel,
        radius: 6,
        frame: "btn",
      });
      const t = this.text(x, y - 1, glyph, {
        size: 18,
        bold: true,
        color: DG_THEME.accentGold,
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

  /** Small uppercase gold section label + optional muted right text. */
  section(y: number): {
    left: Phaser.GameObjects.Text;
    right: Phaser.GameObjects.Text;
  } {
    return {
      left: this.text(16, y, "", {
        size: 12,
        bold: true,
        color: DG_THEME.accentGold,
        originY: 0.5,
      }).setLetterSpacing(1.5),
      right: this.text(524, y, "", {
        size: 12,
        color: DG_THEME.textSecondary,
        originX: 1,
        originY: 0.5,
      }),
    };
  }
}

/**
 * Halo behind an item name whose item rolled two or more top-5% affixes, in
 * `color` (the item's rarity colour; `on` false clears it). Pixel text
 * shadow, so it works in every renderer.
 */
type PaintedText = { color?: string; fontStyle?: string; glow?: string };

/** Blur (px) of the halo `setTextGlow` paints behind a name. */
const GLOW_BLUR = 10;

/**
 * The parts of a Phaser `Text` read back here, as a structural type: the fake
 * scene's stand-ins carry none of it, and a real Text carries all of it.
 */
type LiveText = {
  context?: CanvasRenderingContext2D | null;
  letterSpacing?: number;
  padding?: { left?: number; right?: number } | null;
  style?: {
    color?: string;
    fontStyle?: string;
    fontSize?: string;
    fontFamily?: string;
    strokeThickness?: number;
    wordWrap?: unknown;
    shadowColor?: string;
    shadowBlur?: number;
    shadowStroke?: boolean;
    shadowFill?: boolean;
  } | null;
};

/**
 * What the helpers below last wrote to each Text. `setColor`, `setFontStyle`
 * and `setShadow` each re-render the text's canvas — a full measureText plus a
 * texture upload — even when the value is unchanged, and a warm panel repaint
 * walks every label it painted on the way out. Remembering the last value
 * makes repainting unchanged content free.
 */
const paintedText = new WeakMap<Phaser.GameObjects.Text, PaintedText>();

/**
 * A Text is born with its style already applied, so the style it was created
 * with is the style it shows. Remembering it here lets a label built in its
 * final style skip the recolour and re-weight a caller would otherwise do on
 * the very next line; `painted` still verifies both against the live style.
 */
function rememberFreshPaint(
  t: Phaser.GameObjects.Text,
  style: Phaser.Types.GameObjects.Text.TextStyle,
): void {
  paintedText.set(t, {
    color: style.color as string,
    fontStyle: style.fontStyle as string,
    glow: "",
  });
}

/**
 * The remembered style, minus any field the Text no longer matches. A direct
 * `setColor` / `setFontStyle` / `setShadow` elsewhere overwrites the style
 * without telling this cache, so a stale entry would make the next helper call
 * skip a write the label still needs. Reading the live style back and
 * forgetting what disagrees keeps every helper safe to mix with direct writes.
 */
function painted(t: Phaser.GameObjects.Text): PaintedText {
  const known = paintedText.get(t) ?? {};
  const style = (t as unknown as LiveText).style;
  // The fake scene hands back a recording stub, not a style object: nothing to
  // verify against, so trust what the helpers wrote.
  if (!style || typeof style !== "object") return known;
  const next: PaintedText = { ...known };
  if (next.color !== undefined && style.color !== next.color) delete next.color;
  if (next.fontStyle !== undefined && style.fontStyle !== next.fontStyle) {
    delete next.fontStyle;
  }
  if (next.glow !== undefined && !glowMatches(style, next.glow)) {
    delete next.glow;
  }
  return next;
}

/** True when `style` already carries exactly the shadow `setTextGlow` writes. */
function glowMatches(
  style: NonNullable<LiveText["style"]>,
  glow: string,
): boolean {
  if (glow === "") {
    return style.shadowBlur === 0 && !style.shadowStroke && !style.shadowFill;
  }
  return (
    style.shadowColor === glow &&
    style.shadowBlur === GLOW_BLUR &&
    style.shadowFill === true &&
    !style.shadowStroke
  );
}

/** Recolour a Text, skipping the canvas re-render when it is already that colour. */
export function setTextColor(t: Phaser.GameObjects.Text, color: string): void {
  const known = painted(t);
  if (known.color === color) return;
  paintedText.set(t, { ...known, color });
  t.setColor(color);
}

/** Re-weight a Text, skipping the re-render when the weight already matches. */
export function setTextFontStyle(
  t: Phaser.GameObjects.Text,
  fontStyle: string,
): void {
  const known = painted(t);
  if (known.fontStyle === fontStyle) return;
  paintedText.set(t, { ...known, fontStyle });
  t.setFontStyle(fontStyle);
}

/** Glow a Text, skipping the re-render when the glow already matches. */
export function setTextGlow(
  t: Phaser.GameObjects.Text,
  color: string,
  on: boolean,
): void {
  const glow = on ? color : "";
  const known = painted(t);
  if (known.glow === glow) return;
  paintedText.set(t, { ...known, glow });
  if (on) {
    t.setShadow(0, 0, color, GLOW_BLUR, false, true);
  } else {
    t.setShadow(0, 0, "#000000", 0, false, false);
  }
}

/**
 * A card / night-drop row stat line. Its text runs are created on demand, so
 * every part of `itemKeyStatParts` gets laid out and nothing is dropped by a
 * fixed pool; `layoutRuns` still trims what does not fit and marks the cut
 * with "…".
 */
export type StatLine = {
  /** Runs created so far (hidden ones included). */
  readonly runs: readonly Phaser.GameObjects.Text[];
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
  const runs: Phaser.GameObjects.Text[] = [];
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
        const t = kit.text(x, y, part.text, {
          size,
          color: part.color ?? baseColor,
          ...(part.bold ? { bold: true } : {}),
        });
        if (after) {
          const prev = runs[runs.length - 1] ?? after;
          kit.root.moveTo(t, kit.root.getIndex(prev) + 1);
        }
        runs.push(t);
      };
      // Grow only while the line still has room. A part that starts at the
      // right edge would be measured, trimmed and hidden — a whole label, its
      // canvas and its texture paid for nothing.
      for (;;) {
        layoutRuns(runs, parts, x, y, right, baseColor);
        if (runs.length >= parts.length) return;
        const last = runs[runs.length - 1];
        if (last && (!last.visible || last.x + last.width >= right)) return;
        grow();
      }
    },
  };
}

/**
 * Lay a one-line stat entry (card / night-drop row) out left to right, trimming
 * the run that no longer fits and hiding the ones after it. Plain runs fall
 * back to `baseColor`; rolled runs keep their own colour and boldness.
 */
export function layoutRuns(
  runs: readonly Phaser.GameObjects.Text[],
  parts: readonly StatPart[],
  x: number,
  y: number,
  right: number,
  baseColor: string,
): void {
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
    setTextColor(t, part.color ?? baseColor);
    setTextFontStyle(t, part.bold ? "bold" : "normal");
    fitText(t, part.text, right - px);
    px += t.width || 0;
    // A trimmed run ends in "…", so nothing after it can fit either.
    cut = t.text !== part.text;
  }
  // A separator whose stat did not fit would dangle at the end of the line.
  for (let i = runs.length - 1; i >= 0; i--) {
    const t = runs[i]!;
    if (!t.visible) continue;
    if (/^[\s·]+$/.test(t.text)) t.setVisible(false);
    break;
  }
}

type ButtonSetOpts = Parameters<Button["set"]>[0];

/** Move the button box (and its tap zone) when `set` changes x / w. */
function moveButton(box: Box, btn: Button, o: ButtonSetOpts): void {
  if (o.x === undefined && o.w === undefined) return;
  box.move(o.x ?? box.x, box.y, o.w ?? box.w, box.h);
  btn.tap.move(box.x, box.y, box.w, box.h);
}

/** Icon sits left of the label; together they are centred. */
function layoutButtonContent(
  box: Box,
  text: Phaser.GameObjects.Text,
  iconImg: Phaser.GameObjects.Image | null,
  icon: UiIconName | null,
): void {
  const labelW = text.width || 0;
  const iconW = icon && iconImg ? 28 : 0;
  const cx = box.x + box.w / 2;
  text.setPosition(cx + iconW / 2, box.y + box.h / 2);
  iconImg?.setPosition(cx - labelW / 2 - iconW / 2 + 4, box.y + box.h / 2);
}

/** Visibility / pressability pass for the box, label and icon. */
function paintButtonVisibility(
  box: Box,
  text: Phaser.GameObjects.Text,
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
 * Set `str` and, when it is too wide, shrink the font a pixel at a time down to
 * `minPx` so the whole line still reads (long header subtitles). Falls back to
 * `fitText`'s ellipsis only if it cannot fit even at `minPx`.
 */
export function fitTextShrinking(
  t: Phaser.GameObjects.Text,
  str: string,
  maxW: number,
  minPx = 10,
): void {
  const startPx = Number.parseFloat(String(t.style.fontSize)) || 13;
  let px = startPx;
  if (!fitUpToDate(t, str, maxW)) {
    // Measure each step instead of rendering it: `setFontSize` re-rasterises too.
    while (px > minPx) {
      const w = lineWidthAt(t, str, px);
      if (w === null || w <= maxW) break;
      px -= 1;
    }
    if (px !== startPx) t.setFontSize(px);
  }
  fitText(t, str, maxW);
}

/**
 * Gold pill value: shrinks so a big purse ("99999g") stays inside the pill
 * instead of spilling over its right edge and the close button.
 */
export function fitGoldText(t: Phaser.GameObjects.Text, str: string): void {
  fitTextShrinking(t, str, 62, 12);
}

/**
 * Width Phaser would give `str` on one line of `t`, measured on the Text's own
 * canvas context instead of by rendering it. Null when the answer has to come
 * from Phaser: multi-line or wrapped strings measure as their widest rendered
 * line, and a stand-in object (the fake scene in unit tests) has no context.
 */
function lineWidth(t: Phaser.GameObjects.Text, str: string): number | null {
  const style = (t as unknown as LiveText).style;
  const px = Number.parseFloat(String(style?.fontSize)) || 13;
  return lineWidthAt(t, str, px);
}

/** `lineWidth` at a given font size (`fitTextShrinking` measures its steps). */
function lineWidthAt(
  t: Phaser.GameObjects.Text,
  str: string,
  px: number,
): number | null {
  const text = t as unknown as LiveText;
  const style = text.style;
  const ctx = text.context;
  if (!style?.fontFamily || !ctx || typeof ctx.measureText !== "function") {
    return null;
  }
  if (style.wordWrap || str.includes("\n")) return null;
  ctx.font = [style.fontStyle, `${px}px`, style.fontFamily].join(" ").trim();
  // Mirrors Phaser's GetTextSize: stroke width plus the glyphs (per character
  // when letter spacing is on), rounded up, plus the Text's padding.
  const spacing = text.letterSpacing ?? 0;
  let w = style.strokeThickness ?? 0;
  if (spacing === 0) {
    w += ctx.measureText(str).width;
  } else {
    for (let i = 0; i < str.length; i++) w += ctx.measureText(str[i]!).width;
    w += spacing * Math.max(0, str.length - 1);
  }
  return Math.ceil(w) + (text.padding?.left ?? 0) + (text.padding?.right ?? 0);
}

/**
 * The last label `fitText` produced for a Text, so fitting the same request
 * again measures nothing. A warm panel reopen re-fits every card label; the
 * answer cannot have changed unless the Text, its font or the request did,
 * and all three are checked before trusting this.
 */
type FitMemo = { src: string; maxW: number; font: string; out: string };
const fitMemo = new WeakMap<Phaser.GameObjects.Text, FitMemo>();

/** The font Phaser draws a Text in (`"bold 15px Family"`); "" for a stand-in. */
function fontOf(t: Phaser.GameObjects.Text): string {
  const style = (t as unknown as LiveText).style;
  if (!style?.fontFamily) return "";
  return [style.fontStyle, style.fontSize, style.fontFamily].join(" ").trim();
}

/** True when `t` already shows the label `fitText` would produce for this request. */
function fitUpToDate(
  t: Phaser.GameObjects.Text,
  str: string,
  maxW: number,
): boolean {
  const memo = fitMemo.get(t);
  return (
    memo !== undefined &&
    memo.src === str &&
    memo.maxW === maxW &&
    memo.font === fontOf(t) &&
    t.text === memo.out
  );
}

/**
 * Trim `str` with "…" until the text fits `maxW` (no-op when width is unknown).
 * The widest fitting prefix is found by measuring, then written once: `setText`
 * re-rasterises and re-uploads the whole label, so trimming a character at a
 * time re-renders it a dozen times — even when the label on screen already ends
 * up identical, which is what a warm panel reopen was paying for.
 */
export function fitText(
  t: Phaser.GameObjects.Text,
  str: string,
  maxW: number,
): void {
  if (fitUpToDate(t, str, maxW)) return;
  const full = lineWidth(t, str);
  if (full === null) {
    t.setText(str);
    trimByRendering(t, str, maxW);
    // Phaser's own width answered this one; nothing worth remembering.
    fitMemo.delete(t);
    return;
  }
  const out = full <= maxW ? str : trimmedToWidth(t, str, maxW);
  t.setText(out);
  fitMemo.set(t, { src: str, maxW, font: fontOf(t), out });
}

/** The widest prefix of `str` that fits `maxW` with an "…" (at least one char). */
function trimmedToWidth(
  t: Phaser.GameObjects.Text,
  str: string,
  maxW: number,
): string {
  let lo = 1;
  let hi = str.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const candidate = `${str.slice(0, mid).trimEnd()}…`;
    const w = lineWidth(t, candidate);
    if (w !== null && w <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return `${str.slice(0, lo).trimEnd()}…`;
}

/** Fallback trim against Phaser's own width, for text that cannot be measured. */
function trimByRendering(
  t: Phaser.GameObjects.Text,
  str: string,
  maxW: number,
): void {
  let s = str;
  while (s.length > 1 && (t.width || 0) > maxW) {
    s = s.slice(0, -1);
    t.setText(`${s.trimEnd()}…`);
  }
}
