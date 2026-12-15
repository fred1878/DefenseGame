/**
 * Fit helpers for labels that are canvas `Text`s: fitting measures the Text's
 * own context instead of re-rendering the whole text once per trimmed
 * character, and remembers the last answer a Text was given.
 */
import type { LiveText } from "./labelPaint";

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
export function lineWidth(
  t: Phaser.GameObjects.Text,
  str: string,
): number | null {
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
