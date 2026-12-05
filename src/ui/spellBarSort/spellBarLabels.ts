import type Phaser from "phaser";
import {
  canvasCardLabel,
  cardAtlasHasGlyphs,
  createCardLabel,
  type CardLabel,
  type CardLabelStyle,
  type LabelHost,
} from "../gearPanel/cardLabelAtlas";
import { uiTextStyle } from "../layout/uiTextStyle";

/** A spell-sheet label: a BitmapText from the shared atlas when it can draw one. */
export type SpellSheetLabel = CardLabel;

/** The atlas face is picked by size and weight only (its size is not a key). */
export type SpellSheetLabelStyle = Omit<CardLabelStyle, "title" | "glow">;

/**
 * The sheet's plain scene + layer as the shared atlas needs them, which the
 * shop panels hand a `DgKit`. The canvas Text is what a scene without
 * BitmapText (a headless test) or before the webfont has loaded draws.
 */
function hostFor(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
): LabelHost {
  return {
    scene,
    root,
    text: (x, y, str, o) =>
      scene.add
        .text(
          x,
          y,
          str,
          uiTextStyle(scene, {
            fontSize: `${o.size}px`,
            ...(o.color ? { color: o.color } : {}),
            ...(o.bold ? { fontStyle: "bold" } : {}),
            ...(o.letterSpacing ? { letterSpacing: o.letterSpacing } : {}),
          }),
        )
        .setOrigin(o.originX ?? 0, o.originY ?? 0),
  };
}

/**
 * A label for the spell sheet, drawn in `root`'s atlas and returned unparented
 * (the caller adds it where it belongs in the layer). The shops get their speed
 * from drawing every label out of one baked glyph atlas instead of one canvas
 * `Text` (and its texture upload) per label; the sheet's fixed-position labels
 * use the same route. A string with a glyph the atlas lacks has to stay a
 * canvas Text — a missing glyph would silently drop out of the bitmap run.
 */
export function spellSheetLabel(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  x: number,
  y: number,
  str: string,
  style: SpellSheetLabelStyle,
): SpellSheetLabel {
  const host = hostFor(scene, root);
  if (!cardAtlasHasGlyphs(str)) {
    return canvasCardLabel(host, x, y, str, style);
  }
  const made = createCardLabel(host, x, y, str, style);
  // The sheet adds every piece of a layer in its own order (chip pill, grain,
  // then the name; slot frame, icon, then the labels). A label the helper
  // parented while creating it would sit under the pieces added after it, so
  // it is handed back unparented and the caller's `add` decides z.
  made.obj.parentContainer?.remove(made.obj);
  return made;
}
