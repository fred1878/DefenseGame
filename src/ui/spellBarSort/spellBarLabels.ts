import type Phaser from "phaser";
import {
  cardAtlasHasGlyphs,
  createHostCardLabel,
  type CardLabel,
  type CardLabelStyle,
  type LabelHost,
} from "../gearPanel/cardLabelAtlas";
import { uiTextStyle } from "../layout/uiTextStyle";

/** A spell-sheet label: a BitmapText from the shared atlas when it can draw one. */
export type SpellLabel = CardLabel;

/** The atlas face is picked by size and weight only (its size is not a key). */
export type SpellLabelStyle = Omit<CardLabelStyle, "title" | "glow">;

/**
 * Bridge the sheet's plain scene + layer to the shared label atlas, which the
 * shop panels hand a `DgKit`. The fallback Text is what a scene without
 * BitmapText (a headless test) or before the webfont has loaded draws.
 */
function hostFor(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
): LabelHost {
  return {
    scene,
    root,
    text: (x, y, str, o) => {
      const text = scene.add.text(
        x,
        y,
        str,
        uiTextStyle(scene, {
          fontSize: `${o.size}px`,
          ...(o.color ? { color: o.color } : {}),
          ...(o.bold ? { fontStyle: "bold" } : {}),
          ...(o.letterSpacing ? { letterSpacing: o.letterSpacing } : {}),
        }),
      );
      return text.setOrigin(o.originX ?? 0, o.originY ?? 0);
    },
  };
}

/** A canvas Text behind the label calls: wrapped copy and atlas-less glyphs. */
function canvasLabel(
  scene: Phaser.Scene,
  x: number,
  y: number,
  str: string,
  style: SpellLabelStyle,
  wrapWidth?: number,
): SpellLabel {
  const text = scene.add.text(
    x,
    y,
    str,
    uiTextStyle(scene, {
      fontSize: `${style.size}px`,
      color: style.color,
      ...(style.bold ? { fontStyle: "bold" } : {}),
      ...(wrapWidth ? { wordWrap: { width: wrapWidth }, lineSpacing: 1 } : {}),
      ...(style.letterSpacing ? { letterSpacing: style.letterSpacing } : {}),
    }),
  );
  text.setOrigin(style.originX ?? 0, style.originY ?? 0);
  const shown = { current: str };
  const label: SpellLabel = {
    obj: text,
    bitmap: false,
    get text() {
      return shown.current;
    },
    width: () => text.width,
    height: () => text.height,
    get x() {
      return text.x;
    },
    get y() {
      return text.y;
    },
    get visible() {
      return text.visible;
    },
    setText: (next) => {
      shown.current = next;
      text.setText(next);
      return label;
    },
    setColor: (color) => {
      text.setColor(color);
      return label;
    },
    setFontStyle: (next) => {
      text.setFontStyle(next);
      return label;
    },
    setVisible: (on) => {
      text.setVisible(on);
      return label;
    },
    setAlpha: (alpha) => {
      text.setAlpha(alpha);
      return label;
    },
    setPosition: (nextX, nextY) => {
      text.setPosition(nextX, nextY);
      return label;
    },
    setOrigin: (originX, originY) => {
      text.setOrigin(originX, originY);
      return label;
    },
    setGlow: () => label,
    // Wrapped copy is laid out by its own container; the atlas path is what
    // fits a single line to a width.
    fit: (next) => {
      shown.current = next;
      text.setText(next);
      return label;
    },
    // The sheet wraps its copy when it builds the Text (`wrapWidth` above), so
    // the atlas path's runtime wrap only has to keep the contract: wrap to
    // `lines`, cut the last one, and say whether anything was cut.
    wrap: (next, maxW, lines) => {
      text.setText(next);
      text.setWordWrapWidth(maxW, false);
      const rows = text.getWrappedText(next);
      if (rows.length <= lines) {
        shown.current = next;
        return true;
      }
      const cut = rows.slice(0, lines);
      cut[cut.length - 1] = `${cut[cut.length - 1] ?? ""}…`;
      shown.current = cut.join("\n");
      text.setText(shown.current);
      return false;
    },
    setSize: (px) => {
      text.setFontSize(px);
      return label;
    },
    shrink: (next) => {
      shown.current = next;
      text.setText(next);
      return label;
    },
  };
  return label;
}

/**
 * A label for the spell sheet, drawn in `root`'s atlas and returned unparented
 * (the caller adds it where it belongs in the layer). The shops get their speed
 * from drawing every label out of one baked glyph atlas instead of one canvas
 * `Text` (and its texture upload) per label; the sheet's fixed-position labels
 * use the same route through the shared atlas. Wrapped card copy keeps a canvas
 * Text (a `BitmapText` cannot wrap), and so does text that can carry a glyph
 * the atlas does not have (its charset is a fixed ASCII set).
 */
export function spellLabel(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  x: number,
  y: number,
  str: string,
  style: SpellLabelStyle,
  wrapWidth?: number,
): SpellLabel {
  if (wrapWidth !== undefined && wrapWidth > 0) {
    return canvasLabel(scene, x, y, str, style, wrapWidth);
  }
  if (!cardAtlasHasGlyphs(str)) {
    return canvasLabel(scene, x, y, str, style);
  }
  const made = createHostCardLabel(hostFor(scene, root), x, y, str, style);
  // The sheet adds every piece of a layer in its own order (chip pill, grain,
  // then the name; slot frame, icon, then the labels). A label the helper
  // parented while creating it would sit under the pieces added after it, so
  // it is handed back unparented and the caller's `add` decides z.
  made.obj.parentContainer?.remove(made.obj);
  return made;
}
