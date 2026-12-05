/**
 * One glyph atlas for the panel labels (shop card name, meta, price and stat
 * runs; header, tabs, section headings, pager, footer and action buttons).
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
 * fitted label and the glyphs it draws agree. A name that needs the top-5%
 * affix halo keeps a canvas Text, since only a canvas shadow can draw it:
 * `createLabel` returns null for `glow` and the caller falls back.
 *
 * The atlas is baked only after the web font it draws has loaded: baked
 * earlier, it would keep the fallback face and its advances for the life of
 * the panel. Until then `ensureCardLabelFont` returns null and the labels stay
 * canvas Texts, which re-render when the face arrives, and the next build
 * bakes the atlas for real.
 */
import type Phaser from "phaser";
import { uiTextResolution } from "../../core/render/displayScale";
import {
  layoutPlateFont,
  type PlateFontLayout,
  plateFontData,
} from "../hud/plateBitmapFont";
import { UI_FONT_FAMILY } from "../layout/uiTextStyle";
import { DG_TITLE_FONT, hexToInt } from "../theme/dgTheme";
import type { DgKit, TextOpts } from "./dgPanelKit";

/**
 * Paint and fit helpers for labels that are canvas `Text`s: colour, weight and
 * glow are skipped when the label already shows them, and fitting measures
 * instead of re-rendering the whole text once per trimmed character. The
 * bitmap atlas below falls back to these when a scene cannot draw a BitmapText
 * (a glow name, a headless test, a build without BitmapText).
 */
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
export function rememberFreshPaint(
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
 * Set `str` and, when it is too wide, shrink the font a pixel at a time down to
 * `minPx` so the whole line still reads (long header subtitles). Falls back to
 * `fitText`'s ellipsis only if it cannot fit even at `minPx`.
 */
export function fitTextShrinking(
  t: Phaser.GameObjects.Text,
  str: string,
  maxW: number,
  minPx = 10,
): string {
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
  return fitText(t, str, maxW);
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
): string {
  if (fitUpToDate(t, str, maxW)) return fitMemo.get(t)!.out;
  const full = lineWidth(t, str);
  if (full === null) {
    t.setText(str);
    const out = trimByRendering(t, str, maxW);
    // Phaser's own width answered this one; nothing worth remembering.
    fitMemo.delete(t);
    return out;
  }
  const out = full <= maxW ? str : trimmedToWidth(t, str, maxW);
  t.setText(out);
  fitMemo.set(t, { src: str, maxW, font: fontOf(t), out });
  return out;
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
): string {
  let s = str;
  let out = str;
  while (s.length > 1 && (t.width || 0) > maxW) {
    s = s.slice(0, -1);
    out = `${s.trimEnd()}…`;
    t.setText(out);
  }
  return out;
}

export type CardLabelStyle = {
  /** CSS pixel size. */
  size: number;
  color: string;
  bold?: boolean;
  /** Pixel title face (the price) instead of the UI face. */
  title?: boolean;
  originX?: number;
  originY?: number;
  /** Two or more top-5% affixes: a shadow only a canvas Text can draw. */
  glow?: boolean;
  /** Extra px between glyphs (a canvas Text's `setLetterSpacing`). */
  letterSpacing?: number;
};

/** A canvas Text or a BitmapText, behind the calls the panels make on labels. */
export type CardLabel = {
  readonly obj: Phaser.GameObjects.Text | Phaser.GameObjects.BitmapText;
  readonly bitmap: boolean;
  /** The string the label shows, tracked rather than read back from an object. */
  readonly text: string;
  /** The drawn object's placement and paint state, for layout that reads it. */
  readonly x: number;
  readonly y: number;
  readonly visible: boolean;
  width(): number;
  /** Drawn height (a canvas Text's line box; a BitmapText's laid-out run). */
  height(): number;
  setText(str: string): CardLabel;
  setColor(color: string): CardLabel;
  setFontStyle(style: string): CardLabel;
  setVisible(on: boolean): CardLabel;
  setAlpha(alpha: number): CardLabel;
  setPosition(x: number, y: number): CardLabel;
  setOrigin(x: number, y?: number): CardLabel;
  /** Pixel halo (a canvas Text only; a BitmapText ignores it). */
  setGlow(color: string, on: boolean): CardLabel;
  /** Show `str`, trimmed with "…" while it is wider than `maxW`. */
  fit(str: string, maxW: number): CardLabel;
  /**
   * Show `str` over at most `lines` lines of `maxW`: whole words on each line
   * and only the last one cut with "…". True when nothing had to be cut.
   */
  wrap(str: string, maxW: number, lines: number): boolean;
  /** Draw at `px` CSS pixels from here on (a two-line slip's smaller name). */
  setSize(px: number): CardLabel;
  /**
   * Shrink the font down to `minPx` so the whole line finds room, then trim,
   * exactly like `fitTextShrinking` on a canvas Text.
   */
  shrink(str: string, maxW: number, minPx?: number): CardLabel;
};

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
type CardFontMetrics = {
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
function ensurePairs(metrics: CardFontMetrics, str: string): void {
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
function ensureCardLabelFont(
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
function metricsWidth(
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

type BitmapParts = {
  setText?: (str: string) => unknown;
  text: string;
};

/** A canvas Text behind the calls the panels make on labels. */
export function textLabel(t: Phaser.GameObjects.Text): CardLabel {
  // Tracked like a bitmap label's: a fitted line has to report what it shows,
  // and a stand-in Text (the fake scene) has nothing to read back.
  const shown = { current: typeof t.text === "string" ? t.text : "" };
  const label: CardLabel = {
    obj: t,
    bitmap: false,
    get text() {
      return shown.current;
    },
    width: () => t.width,
    height: () => t.height,
    get x() {
      return t.x;
    },
    get y() {
      return t.y;
    },
    get visible() {
      return t.visible;
    },
    setText: (str) => {
      shown.current = str;
      t.setText(str);
      return label;
    },
    setColor: (color) => {
      setTextColor(t, color);
      return label;
    },
    setFontStyle: (style) => {
      setTextFontStyle(t, style);
      return label;
    },
    setVisible: (on) => {
      t.setVisible(on);
      return label;
    },
    setAlpha: (alpha) => {
      t.setAlpha(alpha);
      return label;
    },
    setPosition: (x, y) => {
      t.setPosition(x, y);
      return label;
    },
    setOrigin: (x, y) => {
      t.setOrigin(x, y);
      return label;
    },
    setGlow: (color, on) => {
      setTextGlow(t, color, on);
      return label;
    },
    fit: (str, maxW) => {
      shown.current = fitText(t, str, maxW);
      return label;
    },
    wrap: (str, maxW, lines) => {
      // Measured on the Text's own context; a stand-in cannot, and stays on
      // one line exactly like `fit`.
      const wrapped = wrapTextLabel(t, str, maxW, lines);
      if (shown.current !== wrapped.out) {
        shown.current = wrapped.out;
        t.setText(wrapped.out);
      }
      return wrapped.whole;
    },
    setSize: (px) => {
      const style = (t as unknown as LiveText).style;
      if (Number.parseFloat(String(style?.fontSize)) === px) return label;
      t.setFontSize(px);
      return label;
    },
    shrink: (str, maxW, minPx) => {
      shown.current = fitTextShrinking(t, str, maxW, minPx);
      return label;
    },
  };
  return label;
}

/** The widest prefix of `str` that fits `maxW` with an "…" (or `str` whole). */
function trimmedBy(
  measure: (str: string) => number | null,
  str: string,
  maxW: number,
): string {
  const full = measure(str);
  if (full === null || full <= maxW) return str;
  let lo = 1;
  let hi = str.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    const w = measure(`${str.slice(0, mid).trimEnd()}…`);
    if (w !== null && w <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return `${str.slice(0, lo).trimEnd()}…`;
}

/** `str`'s words, except that "of" stays with the noun that follows it. */
function wordGroups(str: string): string[] {
  const words = str.split(" ");
  const groups: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (words[i] === "of" && i + 1 < words.length) {
      groups.push(`${words[i]} ${words[i + 1]}`);
      i++;
    } else {
      groups.push(words[i]!);
    }
  }
  return groups;
}

/**
 * Wrap a canvas Text's string to at most `lines` lines of `maxW`, and true
 * when nothing had to be cut.
 *
 * `str` over at most `lines` lines of `maxW` (whole words, joined with "\n")
 * and whether nothing had to be cut. "of" keeps the noun after it (`wordGroups`),
 * as on the mockup's tall slip, so the break falls before the suffix rather
 * than inside it.
 */
export function wrapTextLabel(
  t: Phaser.GameObjects.Text,
  str: string,
  maxW: number,
  lines: number,
): { out: string; whole: boolean } {
  return wrapLines((s) => lineWidth(t, s), str, maxW, lines);
}

function wrapLines(
  measure: (str: string) => number | null,
  str: string,
  maxW: number,
  lines: number,
): { out: string; whole: boolean } {
  const full = measure(str);
  if (full === null || full <= maxW) return { out: str, whole: true };
  const groups = wordGroups(str);
  const out: string[] = [];
  let whole = true;
  let i = 0;
  while (i < groups.length && out.length < lines) {
    if (out.length === lines - 1) {
      // The last line takes the rest, cut with "…" only if it must.
      const rest = groups.slice(i).join(" ");
      const kept = trimmedBy(measure, rest, maxW);
      if (kept !== rest) whole = false;
      out.push(kept);
      i = groups.length;
      break;
    }
    let line = groups[i]!;
    i++;
    while (i < groups.length) {
      const next = `${line} ${groups[i]}`;
      const w = measure(next);
      if (w === null || w > maxW) break;
      line = next;
      i++;
    }
    const kept = trimmedBy(measure, line, maxW);
    if (kept !== line) whole = false;
    out.push(kept);
  }
  return { out: out.join("\n"), whole };
}

/**
 * Trim `str` with "…" until the glyph run fits `maxW`, measuring the atlas
 * advances (no setText per step), then write the result once.
 */
function fitBitmap(
  put: (str: string) => void,
  metrics: CardFontMetrics,
  size: number,
  str: string,
  maxW: number,
  letterSpacing: number,
): void {
  // It may already show `str` and still be too wide (a name shown before the
  // card narrowed), so the width decides, not the current string.
  if (metricsWidth(metrics, str, size, letterSpacing) <= maxW) {
    put(str);
    return;
  }
  for (let n = str.length - 1; n > 0; n--) {
    const candidate = `${str.slice(0, n).trimEnd()}…`;
    if (metricsWidth(metrics, candidate, size, letterSpacing) <= maxW) {
      put(candidate);
      return;
    }
  }
  put("…");
}

type Tintable = {
  setTint?: (tint: number) => void;
  tintTopLeft?: number;
};

type BitmapExtras = {
  setFont?: (key: string, size?: number) => unknown;
  setFontSize?: (px: number) => unknown;
  setLetterSpacing?: (px: number) => unknown;
};

/** A BitmapText from the shared atlas, behind the same label calls. */
function bitmapLabel(
  scene: Phaser.Scene,
  b: Phaser.GameObjects.BitmapText,
  metrics0: CardFontMetrics,
  style: CardLabelStyle,
  str: string,
): CardLabel {
  const tinted = b as unknown as Tintable;
  const parts = b as unknown as BitmapParts;
  const extras = b as unknown as BitmapExtras;
  let metrics = metrics0;
  let fontSize = style.size;
  let bold = !!style.bold;
  const spacing = style.letterSpacing ?? 0;
  // What the label shows, tracked here: it is the text the width sums and the
  // trim compares, not a read back from an object that may not have laid out.
  const shown = { current: str };
  const put = (next: string): void => {
    if (shown.current === next) return;
    shown.current = next;
    // Phaser lays the string out with the kerning table, so fill it first.
    ensurePairs(metrics, next);
    parts.setText?.(next);
  };
  const label: CardLabel = {
    obj: b,
    bitmap: true,
    get text() {
      return shown.current;
    },
    // Measured, not read back: BitmapText.width is inflated until it drew.
    width: () => metricsWidth(metrics, shown.current, fontSize, spacing),
    height: () => b.height,
    get x() {
      return b.x;
    },
    get y() {
      return b.y;
    },
    get visible() {
      return b.visible;
    },
    setText: (next) => {
      put(next);
      return label;
    },
    // Tinting is free: the atlas glyphs are white.
    setColor: (color) => {
      const tint = hexToInt(color);
      if (tinted.tintTopLeft !== tint) tinted.setTint?.(tint);
      return label;
    },
    // A new weight is another atlas (one bake per face/size/weight); the same
    // atlas texture is drawn at the label's current size.
    setFontStyle: (next) => {
      const wantBold = next === "bold";
      if (wantBold === bold) return label;
      // The same face and size at the other weight: another atlas, same label.
      const weight: CardLabelStyle = { ...style, bold: wantBold };
      const nextMetrics = ensureCardLabelFont(scene, weight);
      if (!nextMetrics) return label;
      metrics = nextMetrics;
      bold = wantBold;
      ensurePairs(metrics, shown.current);
      extras.setFont?.(cardFontKey(weight), fontSize);
      return label;
    },
    setVisible: (on) => {
      b.setVisible(on);
      return label;
    },
    setAlpha: (alpha) => {
      b.setAlpha(alpha);
      return label;
    },
    setPosition: (x, y) => {
      b.setPosition(x, y);
      return label;
    },
    setOrigin: (x, y) => {
      b.setOrigin(x, y ?? x);
      return label;
    },
    // Only a canvas Text can draw the affix halo: the name stays a Text.
    setGlow: () => label,
    fit: (next, maxW) => {
      fitBitmap(put, metrics, fontSize, next, maxW, spacing);
      return label;
    },
    wrap: (next, maxW, lines) => {
      const wrapped = wrapLines(
        (s) => metricsWidth(metrics, s, fontSize, spacing),
        next,
        maxW,
        lines,
      );
      put(wrapped.out);
      return wrapped.whole;
    },
    setSize: (px) => {
      if (px === fontSize) return label;
      fontSize = px;
      extras.setFontSize?.(px);
      return label;
    },
    shrink: (next, maxW, minPx = 10) => {
      let px = style.size;
      while (px > minPx && metricsWidth(metrics, next, px, spacing) > maxW) {
        px -= 1;
      }
      if (px !== fontSize) {
        fontSize = px;
        extras.setFontSize?.(px);
      }
      fitBitmap(put, metrics, fontSize, next, maxW, spacing);
      return label;
    },
  };
  return label;
}

type BitmapFactory = {
  add: {
    bitmapText: (
      x: number,
      y: number,
      font: string,
      text: string,
      size: number,
    ) => Phaser.GameObjects.BitmapText;
  };
};

/**
 * The part of a panel kit a label needs: the scene that bakes and draws it, the
 * layer it is added to, and the canvas-Text factory it falls back to. A whole
 * `DgKit` satisfies it, and so does a small adapter for panels (the spell
 * sheet) that own their layers instead of building a kit.
 */
export type LabelHost = Pick<DgKit, "scene" | "root" | "text">;

export function createHostLabel(
  host: LabelHost,
  x: number,
  y: number,
  str: string,
  style: CardLabelStyle,
): CardLabel | null {
  if (style.glow) return null;
  const metrics = ensureCardLabelFont(host.scene, style);
  if (metrics === null) return null;
  // The BitmapText lays the string out as it is created: the table first.
  ensurePairs(metrics, str);
  const label = (host.scene as unknown as BitmapFactory).add.bitmapText(
    x,
    y,
    cardFontKey(style),
    str,
    style.size,
  );
  if (typeof (label as unknown as Tintable).setTint !== "function") {
    label.destroy();
    return null;
  }
  label.setOrigin(style.originX ?? 0, style.originY ?? 0);
  (label as unknown as Tintable).setTint?.(hexToInt(style.color));
  if (style.letterSpacing) label.setLetterSpacing(style.letterSpacing);
  host.root.add(label);
  return bitmapLabel(host.scene, label, metrics, style, str);
}

/**
 * A label from the shared atlas, added to `kit.root` like a canvas Text would
 * be, or null when the scene cannot draw one (headless test, no BitmapText, or
 * a `glow` label that needs the canvas shadow).
 */
export function createLabel(
  kit: DgKit,
  x: number,
  y: number,
  str: string,
  style: CardLabelStyle,
): CardLabel | null {
  return createHostLabel(kit, x, y, str, style);
}

/**
 * A card label: a BitmapText from the shared atlas when this scene can draw
 * one, else (a glow name, a headless test, a build without BitmapText) the
 * canvas Text the cards used before.
 */
export function createHostCardLabel(
  host: LabelHost,
  x: number,
  y: number,
  str: string,
  style: CardLabelStyle,
): CardLabel {
  const label = createHostLabel(host, x, y, str, style);
  if (label) return label;
  return textLabel(
    host.text(x, y, str, {
      size: style.size,
      color: style.color,
      ...(style.bold ? { bold: true } : {}),
      ...(style.title ? { title: true } : {}),
      ...(style.originX !== undefined ? { originX: style.originX } : {}),
      ...(style.originY !== undefined ? { originY: style.originY } : {}),
      ...(style.letterSpacing ? { letterSpacing: style.letterSpacing } : {}),
    } satisfies TextOpts),
  );
}

export function createCardLabel(
  kit: DgKit,
  x: number,
  y: number,
  str: string,
  style: CardLabelStyle,
): CardLabel {
  return createHostCardLabel(kit, x, y, str, style);
}
