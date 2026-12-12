/**
 * Paint helpers for labels that are canvas `Text`s: colour, weight and glow
 * are skipped when the label already shows them, so a warm panel repaint walks
 * every label it painted without re-rendering one.
 */

/** Halo behind an item name whose item rolled two or more top-5% affixes, in
 * `color` (the item's rarity colour; `on` false clears it). Pixel text shadow,
 * so it works in every renderer.
 */
type PaintedText = { color?: string; fontStyle?: string; glow?: string };

/** Blur (px) of the halo `setTextGlow` paints behind a name. */
const GLOW_BLUR = 10;

/**
 * The parts of a Phaser `Text` read back here, as a structural type: the fake
 * scene's stand-ins carry none of it, and a real Text carries all of it.
 */
export type LiveText = {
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
