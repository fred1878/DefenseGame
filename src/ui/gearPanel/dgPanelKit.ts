/**
 * Small drawing kit for the DG Theme panels (Blacksmith / Trader / Inventory):
 * rounded boxes, text presets, tinted line icons, tap zones, buttons, item
 * tiles and the shared header. Coordinates are absolute in the 540×1200 canvas.
 *
 * The class owns the scene handles and the kit's own primitives. The paints and
 * the bigger parts live in `dgKit/`: box faces, action buttons, the stat line,
 * tiles, tabs and the header. Those modules take a narrow `KitPaint`, never the
 * class, and this file re-exports the helpers the panels import from the kit.
 */
import type Phaser from "phaser";
import { PALETTE } from "../theme/uiPalette";
import { DAMAGE_NUMBER_FONT_FAMILY } from "../../config/damageNumbers";
import type { UiFrameName } from "../../content/uiParts";
import { addUiFrame, layoutUiFrame, setUiFrame } from "../layout/uiFrame";
import { uiIconFrame, type UiIconName } from "../icons/uiIcons";
import {
  rerenderTextsWhenFontReady,
  uiTextStyle,
  UI_FONT_FAMILY,
} from "../layout/uiTextStyle";
import { interactiveObjectScreenRect } from "../touch/touchButton";
import {
  DG_ICON_TINT,
  DG_THEME,
  DG_TITLE_FONT,
  hexToInt,
} from "../theme/dgTheme";
import { grainCrop, grainTexture } from "../theme/pixelGrain";
import type { ShopSkin } from "../theme/shopTheme";
import type { ActionStyle } from "./shopPanelView";
import { paintBoxFace } from "./dgKit/boxPaint";
import { createButton } from "./dgKit/button";
import { createHeader } from "./dgKit/header";
import type {
  Box,
  BoxStyle,
  Button,
  Tap,
  TapEvent,
  TapPointer,
  Tile,
  TextOpts,
  TileSkin,
} from "./dgKit/kitTypes";
import { createPager, createSection } from "./dgKit/panelParts";
import { createTabs } from "./dgKit/tabs";
import { createTile } from "./dgKit/tile";
import {
  type CardLabel,
  createLabel,
  rememberFreshPaint,
  textLabel,
} from "./cardLabelAtlas";

export { fitText, fitTextShrinking } from "./cardLabelAtlas";
export { setTextColor, setTextFontStyle, setTextGlow } from "./cardLabelAtlas";
export { buttonMarkWidth } from "./dgKit/button";
export { paintLevelPlate } from "./dgKit/boxPaint";
export { layoutRuns, statLine } from "./dgKit/statLine";
export type { StatLine } from "./dgKit/statLine";
export type {
  Box,
  BoxStyle,
  Button,
  Tap,
  TapEvent,
  TapPointer,
  TextOpts,
  Tile,
  TileSkin,
} from "./dgKit/kitTypes";

export class DgKit {
  /** Texts drawing a web font, re-rendered once that face has loaded. */
  private readonly fontTexts: Phaser.GameObjects.Text[] = [];
  /** A shop material; undefined draws the shared DG panel palette. */
  readonly skin: ShopSkin | undefined;
  /** Shop interiors offset the panel root; e2e taps need screen-space centres. */
  private readonly screenSpaceTapCenter: boolean;

  constructor(
    readonly scene: Phaser.Scene,
    readonly root: Phaser.GameObjects.Container,
    skin?: ShopSkin,
    opts?: { screenSpaceTapCenter?: boolean },
  ) {
    this.skin = skin;
    this.screenSpaceTapCenter = opts?.screenSpaceTapCenter === true;
  }

  /** Screen-space centre for interior taps (nested containers + band). */
  private tapZoneScreenCenter(
    zone: Phaser.GameObjects.Rectangle,
  ): { x: number; y: number } {
    const go = zone as Phaser.GameObjects.GameObject & {
      x: number;
      y: number;
      getWorldTransformMatrix?: (
        matrix: Phaser.GameObjects.Components.TransformMatrix,
      ) => Phaser.GameObjects.Components.TransformMatrix;
      parentContainer?: Phaser.GameObjects.Container | null;
    };
    if (go.getWorldTransformMatrix) {
      const matrix = new Phaser.GameObjects.Components.TransformMatrix();
      go.getWorldTransformMatrix(matrix);
      return { x: matrix.tx, y: matrix.ty };
    }
    let x = go.x;
    let y = go.y;
    for (
      let node = go.parentContainer ?? null;
      node;
      node = node.parentContainer ?? null
    ) {
      x += node.x;
      y += node.y;
    }
    const r = interactiveObjectScreenRect(zone);
    return r ? { x: r.x + r.width / 2, y } : { x, y };
  }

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
   * next build can bake label atlases from the real face. The texts of a
   * sub-kit (a lazily built layer) share this hook.
   */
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

  /**
   * Invisible hit rectangle (top-left x/y) calling `onTap` on pointerup, with
   * the Phaser pointer (x/y in game coordinates) so a zone can tell where the
   * tap landed before it closes or swallows the event.
   */
  tap(
    x: number,
    y: number,
    w: number,
    h: number,
    onTap: (event?: TapEvent, pointer?: TapPointer) => void,
  ): Tap {
    // A zero-sided shape gets no hit area when it is armed, so the zone starts
    // at one pixel: a chip sizes itself from its label on its first paint.
    const zone = this.scene.add
      .rectangle(
        x + w / 2,
        y + h / 2,
        Math.max(1, w),
        Math.max(1, h),
        PALETTE.black,
        0.001,
      )
      .setInteractive();
    zone.on(
      "pointerup",
      (
        pointer: TapPointer | undefined,
        _x: unknown,
        _y: unknown,
        event?: TapEvent,
      ) => {
        if (zone.input?.enabled === false) return;
        onTap(event, pointer);
      },
    );
    this.root.add(zone);
    return {
      zone,
      center: () => {
        if (!this.screenSpaceTapCenter) return { x: zone.x, y: zone.y };
        return this.tapZoneScreenCenter(zone);
      },
      setEnabled: (on) => {
        if (on) zone.setInteractive();
        else zone.disableInteractive();
      },
      move: (nx, ny, nw, nh) => {
        zone.setPosition(nx + nw / 2, ny + nh / 2);
        zone.setSize(nw, nh);
        // Phaser keeps the hit area it armed the zone with: resize that too, so
        // a chip that grows a character can still be tapped on its new width.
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
    return createButton(this, x, y, w, h, label, style, icon, onTap, opts);
  }

  /**
   * Item tile: rarity border, centred icon, item-level badge, white double ring
   * when selected, an optional `i` badge in the corner (`onInfo`) and an
   * optional hold (`onHold`) that locks the item.
   */
  tile(
    x0: number,
    y0: number,
    size: number,
    onTap: (() => void) | null,
    opts: {
      onInfo?: (() => void) | null;
      /** Hold on the tile: the panel locks or unlocks the item. */
      onHold?: (() => void) | null;
      skin?: TileSkin;
    } = {},
  ): Tile {
    return createTile(this, x0, y0, size, onTap, opts);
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
    return createHeader(this, title, onClose, emblem, opts);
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
    return createTabs(this, defs, facePx);
  }

  /** "‹ ›" page buttons centred on `xPrev` / `xNext` at `y` (hidden for one page). */
  pager(
    xPrev: number,
    xNext: number,
    y: number,
    onPage: (delta: number) => void,
  ): { prev: Tap; next: Tap; set(page: number, pages: number): void } {
    return createPager(this, xPrev, xNext, y, onPage);
  }

  /**
   * Small uppercase gold section label + optional muted right text. `facePx`
   * lifts the pair for a screen whose body text runs larger.
   */
  section(y: number, facePx = 9): { left: CardLabel; right: CardLabel } {
    return createSection(this, y, facePx);
  }
}
