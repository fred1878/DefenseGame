/**
 * Bitmap fonts for enemy nameplates, baked at runtime from the same web font,
 * colour, stroke and shadow the canvas Text labels used.
 *
 * A canvas Text re-rasterises and re-uploads its texture on every setText (HP
 * labels change on every hit) and each label is its own texture, which splits
 * the sprite batch. A BitmapText lays out quads from one shared glyph atlas.
 * Glyphs are baked at the render resolution and drawn at 1/resolution, so
 * they stay as sharp as the canvas labels on hi-DPI screens. Spacing comes
 * from per-glyph advances (no kerning), so it can differ by a pixel from the
 * canvas text: a visual change that needs sign-off (docs/PERF_AUDIT.md #8).
 */
import type Phaser from "phaser";
import { uiTextResolution } from "../../core/render/displayScale";
import { UI_FONT_FAMILY } from "../layout/uiTextStyle";

export type PlateFontStyle = {
  /** CSS pixel size the label is drawn at. */
  fontPx: number;
  color: string;
  stroke: string;
  strokeThickness: number;
  shadow?: { offsetX: number; offsetY: number; color: string; blur: number };
  /** Face to bake; defaults to the UI stack. */
  fontFamily?: string;
  /** Weight of the baked face (`bold` for floating damage numbers). */
  fontWeight?: string;
  /** Glyphs to bake; defaults to printable ASCII. */
  charset?: string;
};

/** Printable ASCII: names and `hp/max` digits. */
export const PLATE_CHARSET = Array.from({ length: 95 }, (_, i) =>
  String.fromCharCode(32 + i),
).join("");

type GlyphLayout = {
  code: number;
  x: number;
  y: number;
  w: number;
  h: number;
  advance: number;
};

export type PlateFontLayout = {
  width: number;
  height: number;
  pad: number;
  lineHeight: number;
  /** Glyph size in atlas pixels (CSS size × resolution). */
  size: number;
  glyphs: GlyphLayout[];
};

/**
 * Pack `charset` into rows of an atlas no wider than `maxWidth`, from glyph
 * advances measured at the atlas size. Pure, so it is unit-tested directly.
 */
export function layoutPlateFont(
  charset: string,
  measure: (ch: string) => number,
  size: number,
  pad: number,
  maxWidth = 1024,
  lineHeight = Math.ceil(size * 1.25),
): PlateFontLayout {
  const cellH = lineHeight + pad * 2;
  const glyphs: GlyphLayout[] = [];
  let x = 0;
  let y = 0;
  let width = 0;
  for (const ch of charset) {
    const advance = Math.max(0, measure(ch));
    const w = Math.ceil(advance) + pad * 2;
    if (x > 0 && x + w > maxWidth) {
      x = 0;
      y += cellH;
    }
    glyphs.push({ code: ch.charCodeAt(0), x, y, w, h: cellH, advance });
    x += w;
    width = Math.max(width, x);
  }
  return {
    width: Math.max(1, width),
    height: Math.max(1, y + cellH),
    pad,
    lineHeight,
    size,
    glyphs,
  };
}

/** Phaser bitmap font data (the shape `ParseXMLBitmapFont` returns). */
export function plateFontData(key: string, layout: PlateFontLayout) {
  const chars: Record<number, unknown> = {};
  const { width: tw, height: th } = layout;
  for (const g of layout.glyphs) {
    chars[g.code] = {
      x: g.x,
      y: g.y,
      width: g.w,
      height: g.h,
      centerX: Math.floor(g.w / 2),
      centerY: Math.floor(g.h / 2),
      xOffset: -layout.pad,
      yOffset: -layout.pad,
      xAdvance: Math.round(g.advance),
      data: {},
      kerning: {},
      u0: g.x / tw,
      v0: 1 - g.y / th,
      u1: (g.x + g.w) / tw,
      v1: 1 - (g.y + g.h) / th,
    };
  }
  return {
    font: key,
    size: layout.size,
    lineHeight: layout.lineHeight,
    chars,
  };
}

/** CSS font shorthand for one baked face (`bold 24px "DG Digits", ...`). */
function fontShorthand(size: number, style: PlateFontStyle): string {
  const family = style.fontFamily ?? UI_FONT_FAMILY;
  const weight = style.fontWeight ? `${style.fontWeight} ` : "";
  return `${weight}${size}px ${family}`;
}

/** Glyphs to bake: the caller's set, or the printable ASCII of a plate. */
function plateCharset(style: PlateFontStyle): string {
  return style.charset ?? PLATE_CHARSET;
}

/** Bake (once per scene's texture manager) and register a plate font. */
export function ensurePlateFont(
  scene: Phaser.Scene,
  key: string,
  style: PlateFontStyle,
): number {
  const res = uiTextResolution(scene);
  if (scene.cache.bitmapFont.exists(key)) return res;
  const size = Math.round(style.fontPx * res);
  const font = fontShorthand(size, style);
  const shadow = style.shadow;
  const pad = Math.ceil(
    (style.strokeThickness * res) / 2 +
      (shadow
        ? (shadow.blur +
            Math.max(Math.abs(shadow.offsetX), Math.abs(shadow.offsetY))) *
          res
        : 0) +
      1,
  );
  const probe = document.createElement("canvas").getContext("2d");
  if (probe) probe.font = font;
  // Line box like Phaser Text's: font ascent + descent, baseline at ascent.
  const m = probe?.measureText("|MÉqgy");
  const ascent = Math.ceil(m?.fontBoundingBoxAscent || size * 0.8);
  const descent = Math.ceil(m?.fontBoundingBoxDescent || size * 0.2);
  const layout = layoutPlateFont(
    plateCharset(style),
    (ch) => probe?.measureText(ch).width ?? size * 0.6,
    size,
    pad,
    1024,
    ascent + descent,
  );
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.font = font;
    ctx.textBaseline = "alphabetic";
    ctx.lineJoin = "round";
    ctx.lineWidth = style.strokeThickness * res;
    ctx.strokeStyle = style.stroke;
    ctx.fillStyle = style.color;
    for (const g of layout.glyphs) {
      const ch = String.fromCharCode(g.code);
      const gx = g.x + pad;
      const gy = g.y + pad + ascent;
      // Same order as Phaser Text: stroke, then fill (the shadow is on the fill).
      ctx.shadowColor = "transparent";
      if (style.strokeThickness > 0) ctx.strokeText(ch, gx, gy);
      if (shadow) {
        ctx.shadowColor = shadow.color;
        ctx.shadowBlur = shadow.blur * res;
        ctx.shadowOffsetX = shadow.offsetX * res;
        ctx.shadowOffsetY = shadow.offsetY * res;
      }
      ctx.fillText(ch, gx, gy);
    }
  }
  const texture = scene.textures.addCanvas(key, canvas);
  if (texture) {
    for (const g of layout.glyphs) {
      /* v8 ignore next -- every char in the plate charset measures wider than zero */
      if (g.w > 0)
        texture.add(String.fromCharCode(g.code), 0, g.x, g.y, g.w, g.h);
    }
  }
  scene.cache.bitmapFont.add(key, {
    data: plateFontData(key, layout),
    texture: key,
    frame: null,
  });
  return res;
}
