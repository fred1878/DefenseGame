/**
 * The `CardLabel` the panels draw with: a BitmapText from the shared atlas when
 * the scene can draw one, else the canvas Text the cards used before. Both sit
 * behind the same calls, so a card never knows which one it holds.
 */
import type Phaser from "phaser";
import { hexToInt } from "../../theme/dgTheme";
import type { DgKit, TextOpts } from "../dgPanelKit";
import {
  type CardFontMetrics,
  cardFontKey,
  ensureCardLabelFont,
  ensurePairs,
  metricsWidth,
} from "./cardFontAtlas";
import { fitText, fitTextShrinking, lineWidth } from "./labelFit";
import {
  type LiveText,
  setTextColor,
  setTextFontStyle,
  setTextGlow,
} from "./labelPaint";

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
 * `str` over at most `lines` lines of a Text's width (whole words, joined with
 * "\n") and whether nothing had to be cut. "of" keeps the noun after it
 * (`wordGroups`), as on the mockup's tall slip, so the break falls before the
 * suffix rather than inside it.
 */
function wrapTextLabel(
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
 * `DgKit` satisfies it, and so does the small adapter the spell sheet builds.
 */
export type LabelHost = Pick<DgKit, "scene" | "root" | "text">;

/**
 * A label from the shared atlas, added to `host.root` like a canvas Text would
 * be, or null when the scene cannot draw one (headless test, no BitmapText, or
 * a `glow` label that needs the canvas shadow).
 */
export function createLabel(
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
 * The canvas Text a card label falls back to: the weights and spacing the
 * atlas path would draw, handed to the host's own `text` factory.
 */
export function canvasCardLabel(
  host: LabelHost,
  x: number,
  y: number,
  str: string,
  style: CardLabelStyle,
): CardLabel {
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

/**
 * A card label: a BitmapText from the shared atlas when this scene can draw
 * one, else (a glow name, a headless test, a build without BitmapText) the
 * canvas Text the cards used before.
 */
export function createCardLabel(
  host: LabelHost,
  x: number,
  y: number,
  str: string,
  style: CardLabelStyle,
): CardLabel {
  return (
    createLabel(host, x, y, str, style) ??
    canvasCardLabel(host, x, y, str, style)
  );
}
