/**
 * The shared glyph atlas of the panel labels: which glyphs it carries, the key
 * per face and weight, the bake, and the advances and pair adjustments a label
 * measures with.
 *
 * A canvas Text measures and rasterises its glyph run and uploads a texture,
 * and every label owns one. A BitmapText lays out quads from one shared atlas
 * instead, so a panel uploads one texture per face/size/weight rather than one
 * per label.
 *
 * Glyphs are baked white at the render resolution and each label tints them, so
 * the rarity colours, the gold and the muted text all share a texture, and a
 * label that changes colour or text uploads nothing. Digits come from
 * "DG Digits" and the rest of the stack falls through to Pixelify Sans, as in a
 * canvas Text, because the atlas is baked from the same CSS font stack.
 *
 * Widths are summed from the atlas advances (what BitmapText lays out), not
 * read back from the object: its own width is inflated until it has drawn a
 * frame, which would trim names that fit and place the coin over the name.
 *
 * Kerning: a BitmapText advances glyph by glyph, so the atlas carries a pair
 * adjustment measured from the same font — lazily, for the pairs a label
 * actually shows — and written into the font data's `kerning` table, which is
 * what Phaser's layout applies. The widths below add that table too, so a
 * fitted label and the glyphs it draws agree.
 *
 * The atlas is baked only after the web font it draws has loaded: baked
 * earlier, it would keep the fallback face and its advances for the life of
 * the panel. Until then `ensureCardLabelFont` returns null and the labels stay
 * canvas Texts, which re-render when the face arrives, and the next build
 * bakes the atlas for real.
 */
import type Phaser from "phaser";
import { uiTextResolution } from "../../../core/render/displayScale";
import {
  layoutPlateFont,
  type PlateFontLayout,
  plateFontData,
} from "../../hud/plateBitmapFont";
import { UI_FONT_FAMILY } from "../../layout/uiTextStyle";
import { DG_TITLE_FONT } from "../../theme/dgTheme";
import type { CardLabelStyle } from "./cardLabelText";

/** Printable ASCII plus the glyphs panel labels actually use. */
const CARD_CHARSET = `${Array.from({ length: 95 }, (_, i) =>
  String.fromCharCode(32 + i),
).join("")}·…—–−×°’▲▼‹›`;

const CARD_GLYPHS = new Set(CARD_CHARSET);

/**
 * True when the shared atlas has a glyph for every character of `str`. A label
 * whose text can carry something else (a typed page name, say) has to stay a
 * canvas Text: a missing glyph would silently drop out of the run.
 */
export function cardAtlasHasGlyphs(str: string): boolean {
  for (const ch of str) if (!CARD_GLYPHS.has(ch)) return false;
  return true;
}

/** What a label's width is summed from: the atlas, not the drawn object. */
export type CardFontMetrics = {
  /** Atlas pixel size the advances were measured at. */
  size: number;
  /** Advance per character code, in atlas pixels (0 when the atlas lacks it). */
  advances: Map<number, number>;
  /** The font data whose `kerning` table holds the pair adjustments. */
  fontData: FontData;
  /** Measure `first`+`next` at the atlas size; absent for a registered atlas. */
  measurePair?: (first: number, next: number) => number;
};

/**
 * Atlas key per face and weight (`dg-card-u-b`). Size is not part of the key:
 * one atlas baked at that face's largest size is drawn scaled for every label,
 * so a panel bakes three atlases (UI normal, UI bold, title) instead of one
 * per size, and a smaller label scales a crisp atlas down rather than baking
 * another.
 */
export function cardFontKey(style: {
  bold?: boolean;
  title?: boolean;
}): string {
  if (style.title) return "dg-card-t";
  return `dg-card-u-${style.bold ? "b" : "n"}`;
}

/** CSS size each face's atlas is baked at: the largest size it is drawn at. */
function faceBase(style: CardLabelStyle): number {
  if (style.title) return 32;
  return style.bold ? 18 : 13;
}

/** The CSS font the atlas is baked from: the label's face, weight and size. */
function cssFont(px: number, style: CardLabelStyle): string {
  const weight = style.bold || style.title ? "bold " : "";
  return `${weight}${px}px ${style.title ? DG_TITLE_FONT : UI_FONT_FAMILY}`;
}

/** Faces already asked for, so a cold panel asks `document.fonts` once each. */
const loadingFaces = new Set<string>();

function unquoteFamily(family: string): string {
  return family
    .trim()
    .replace(/^["']|["']$/g, "")
    .trim();
}

/** The named families of a CSS font shorthand (`700 26px "DG Digits", …`). */
function webFamilies(font: string): string[] {
  /* v8 ignore next -- cssFont always writes "<px>px <family>": the regex cannot miss */
  const after = /\d+(?:\.\d+)?px\s+(.+)$/.exec(font)?.[1] ?? "";
  return after
    .split(",")
    .map(unquoteFamily)
    .filter((f) => f !== "");
}

type FaceLike = { family: string; status: string };

/**
 * True when the faces `font`'s stack draws with have loaded.
 *
 * `document.fonts.check(font)` answers false for the whole stack while any
 * face registered under one of its families is in error, and the scene's font
 * loader registers a second "Pixelify Sans" whose load fails: that broken
 * twin would keep the atlas from ever baking. Reading the face set itself
 * ignores the twin and only waits for the faces that draw. A family with no
 * registered face is a local one (always drawable), and only families that are
 * registered have to be loaded.
 */
function facesReady(fonts: FontFaceSet, font: string): boolean {
  // A stand-in face set that cannot be iterated only offers the shorthand check.
  if (
    typeof (fonts as Partial<Iterable<FaceLike>>)[Symbol.iterator] !==
    "function"
  ) {
    return fonts.check(font);
  }
  const declared = new Set(webFamilies(font));
  const registered = new Set<string>();
  const loaded = new Set<string>();
  for (const face of fonts as FontFaceSet & Iterable<FaceLike>) {
    const family = unquoteFamily(face.family);
    if (!declared.has(family)) continue;
    registered.add(family);
    if (face.status === "loaded") loaded.add(family);
  }
  for (const family of registered) {
    if (!loaded.has(family)) return false;
  }
  return true;
}

/**
 * True when `font` (a CSS shorthand) can be drawn. Headless (no
 * `document.fonts`) and browsers without the Font Loading API bake straight
 * away: there is nothing to wait for. Otherwise the first call starts the load
 * and the bake waits for it; a failed load is retried on the next build.
 */
function atlasFaceReady(font: string): boolean {
  /* v8 ignore next -- ensureCardLabelFont returns before this when document is undefined */
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  if (!fonts?.check || !fonts?.load) return true;
  if (facesReady(fonts, font)) return true;
  if (!loadingFaces.has(font)) {
    loadingFaces.add(font);
    void fonts
      .load(font)
      .catch(() => undefined)
      .finally(() => loadingFaces.delete(font));
  }
  return false;
}

type AtlasScene = {
  add?: { bitmapText?: unknown };
  cache?: {
    bitmapFont?: {
      exists?: (key: string) => boolean;
      get?: (key: string) => unknown;
      add?: (key: string, data: unknown) => void;
    };
  };
  textures?: {
    addCanvas?: (
      key: string,
      canvas: HTMLCanvasElement,
    ) => {
      add?: (
        name: string,
        frame: number,
        x: number,
        y: number,
        w: number,
        h: number,
      ) => void;
    } | null;
  };
  registry: { get: (key: string) => unknown };
};

type FontData = {
  size?: number;
  chars?: Record<
    number,
    { xAdvance?: number; kerning?: Record<number, number> }
  >;
};

/**
 * Metrics per registered font data object. Every label asks for its face's
 * metrics, so rebuilding this ~100-entry map per label (86 of them in a
 * blacksmith open) was pure waste: one bake produces one font data object, and
 * that object is the right key for everything computed from it.
 */
const metricsByFontData = new WeakMap<object, CardFontMetrics>();

/** Record `adjust` for the pair `first` → `next`, where Phaser reads it too. */
function setPair(
  metrics: CardFontMetrics,
  first: number,
  next: number,
  adjust: number,
): void {
  // Phaser reads the adjustment off the second glyph: chars[next].kerning[first].
  const glyph = metrics.fontData.chars?.[next];
  if (!glyph) return;
  glyph.kerning ??= {};
  glyph.kerning[first] = adjust;
}

/** The measured `first` → `next` adjustment, or undefined before it is measured. */
function pairAdjust(
  metrics: CardFontMetrics,
  first: number,
  next: number,
): number | undefined {
  return metrics.fontData.chars?.[next]?.kerning?.[first];
}

/** Measure (and remember) every pair `str` lays out that is still unknown. */
export function ensurePairs(metrics: CardFontMetrics, str: string): void {
  const adjust = metrics.measurePair;
  if (!adjust) return;
  let first = -1;
  for (let i = 0; i < str.length; i++) {
    const next = str.charCodeAt(i);
    // A glyph the atlas skips is not drawn, so it has no pair to adjust.
    if (
      first >= 0 &&
      pairAdjust(metrics, first, next) === undefined &&
      metrics.advances.has(first) &&
      metrics.advances.has(next)
    ) {
      setPair(metrics, first, next, adjust(first, next));
    }
    first = next;
  }
}

/** Metrics from a font already registered in the scene's cache (no canvas). */
function metricsFromCache(
  scene: AtlasScene,
  key: string,
): CardFontMetrics | null {
  const entry = scene.cache?.bitmapFont?.get?.(key) as
    | { data?: FontData }
    | FontData
    | undefined;
  const data = (entry as { data?: FontData })?.data ?? (entry as FontData);
  if (!data?.chars || !data.size) return null;
  const known = metricsByFontData.get(data);
  if (known) return known;
  const advances = new Map<number, number>();
  for (const [code, glyph] of Object.entries(data.chars)) {
    advances.set(Number(code), glyph.xAdvance ?? 0);
  }
  // Kerning already in the font data (this module writes it as it measures).
  const metrics: CardFontMetrics = {
    size: data.size,
    advances,
    fontData: data,
  };
  metricsByFontData.set(data, metrics);
  return metrics;
}

/**
 * Register (and, the first time, bake) the atlas for `style`: the metrics its
 * labels measure with, or null when this scene cannot draw one (a headless
 * test, or a build without BitmapText).
 */
export function ensureCardLabelFont(
  scene: Phaser.Scene,
  style: CardLabelStyle,
): CardFontMetrics | null {
  const s = scene as unknown as AtlasScene;
  const key = cardFontKey(style);
  const registered = metricsFromCache(s, key);
  if (registered) return registered;
  if (typeof document === "undefined") return null;
  if (typeof s.add?.bitmapText !== "function") return null;
  if (typeof s.textures?.addCanvas !== "function") return null;
  const res = uiTextResolution(s);
  const atlasPx = Math.round(Math.max(style.size, faceBase(style)) * res);
  const font = cssFont(atlasPx, style);
  // Not baked yet: the glyphs and advances would be the fallback face's, and
  // they would outlive the font's arrival. The caller draws a canvas Text.
  if (!atlasFaceReady(font)) return null;
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) return null;
  probe.font = font;
  const pad = Math.ceil(atlasPx * 0.25) + 2;
  const box = probe.measureText("|MÉqgy");
  const ascent = Math.ceil(box.fontBoundingBoxAscent || atlasPx * 0.8);
  const descent = Math.ceil(box.fontBoundingBoxDescent || atlasPx * 0.2);
  const layout = layoutPlateFont(
    CARD_CHARSET,
    (ch) => probe.measureText(ch).width,
    atlasPx,
    pad,
    1024,
    ascent + descent,
  );
  const canvas = document.createElement("canvas");
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.font = font;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#ffffff";
  for (const g of layout.glyphs) {
    ctx.fillText(String.fromCharCode(g.code), g.x + pad, g.y + pad + ascent);
  }
  const texture = s.textures.addCanvas(key, canvas);
  if (!texture) return null;
  for (const g of layout.glyphs) {
    // Every laid-out glyph is at least its padding wide.
    /* v8 ignore next -- layoutPlateFont adds pad * 2, so w >= 2 */
    if (g.w > 0) {
      texture.add?.(String.fromCharCode(g.code), 0, g.x, g.y, g.w, g.h);
    }
  }
  // The parser's shape is `chars: Record<number, unknown>`: widen it once here,
  // where the glyph records are known to carry `xAdvance` and `kerning`.
  const data = plateFontData(key, layout) as unknown as FontData;
  // Registered before the cache can answer: these metrics keep the measuring
  // context and the unrounded advances a pair adjustment is measured from.
  const metrics = bakedMetrics(layout, atlasPx, probe, font, data);
  metricsByFontData.set(data, metrics);
  s.cache?.bitmapFont?.add?.(key, { data, texture: key, frame: null });
  return metrics;
}

/**
 * Metrics from a fresh bake: rounded advances (what Phaser lays out with) and
 * the raw ones a pair adjustment has to be measured against.
 */
function bakedMetrics(
  layout: PlateFontLayout,
  size: number,
  probe: CanvasRenderingContext2D,
  font: string,
  data: FontData,
): CardFontMetrics {
  const advances = new Map<number, number>();
  const raw = new Map<number, number>();
  for (const g of layout.glyphs) {
    advances.set(g.code, Math.round(g.advance));
    raw.set(g.code, g.advance);
  }
  return {
    size,
    advances,
    fontData: data,
    measurePair: (first, next) => {
      const a = raw.get(first);
      const b = raw.get(next);
      if (a === undefined || b === undefined) return 0;
      probe.font = font;
      const pair = `${String.fromCharCode(first)}${String.fromCharCode(next)}`;
      return Math.round(probe.measureText(pair).width - a - b);
    },
  };
}

/**
 * Width BitmapText lays `str` out at: atlas advances and pair adjustments,
 * scaled, plus the label's letter spacing.
 */
export function metricsWidth(
  metrics: CardFontMetrics,
  str: string,
  size: number,
  letterSpacing = 0,
): number {
  ensurePairs(metrics, str);
  let w = 0;
  let n = 0;
  let first = -1;
  for (const ch of str) {
    const code = ch.charCodeAt(0);
    w += metrics.advances.get(code) ?? 0;
    if (first >= 0) w += pairAdjust(metrics, first, code) ?? 0;
    first = code;
    n++;
  }
  return (w * size) / metrics.size + letterSpacing * Math.max(0, n - 1);
}
