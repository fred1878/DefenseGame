/**
 * Roster labels (endless training, wave planner) drawn from the same glyph
 * atlas as the shop cards and the spell sheet.
 *
 * A canvas `Text` measures, rasterises and uploads its own texture. Those two
 * menus build one per name, stepper value and heading, so opening them pays
 * that cost once per label. A `BitmapText` lays quads from the shared atlas
 * instead: one texture per face, and a later colour or text change uploads
 * nothing. Glyphs the atlas does not have, and a scene that cannot draw a
 * BitmapText, stay canvas Texts — the same fallback the shops use.
 */
import type Phaser from "phaser";
import { DG_TITLE_FONT } from "../theme/dgTheme";
import { uiTextStyle } from "../layout/uiTextStyle";
import {
  canvasCardLabel,
  cardAtlasHasGlyphs,
  createCardLabel,
  type CardLabel,
  type CardLabelStyle,
  type LabelHost,
} from "../gearPanel/cardLabelAtlas";

/** The drawn object, canvas Text or BitmapText, that a row keeps. */
export type RosterLabelObject = CardLabel["obj"];

type FitBox = { maxW: number; minPx: number };

const byObject = new WeakMap<object, CardLabel>();
const fitBox = new WeakMap<object, FitBox>();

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
            ...(o.title ? { fontFamily: DG_TITLE_FONT } : {}),
            fontSize: `${o.size}px`,
            ...(o.color ? { color: o.color } : {}),
            fontStyle: o.bold || o.title ? "bold" : "normal",
            ...(o.letterSpacing ? { letterSpacing: o.letterSpacing } : {}),
          }),
        )
        .setOrigin(o.originX ?? 0, o.originY ?? 0),
  };
}

/**
 * A roster label, unparented: the caller adds it in its own z-order (a row's
 * parts, or the panel root). Registered so {@link setRosterLabelText} can
 * update it without re-rasterising an unchanged bitmap run.
 */
export function rosterLabel(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  x: number,
  y: number,
  str: string,
  style: CardLabelStyle,
): CardLabel {
  const host = hostFor(scene, root);
  const made = cardAtlasHasGlyphs(str)
    ? createCardLabel(host, x, y, str, style)
    : canvasCardLabel(host, x, y, str, style);
  made.obj.parentContainer?.remove(made.obj);
  byObject.set(made.obj, made);
  return made;
}

/**
 * Place a roster label and, when `maxW` is set, shrink it to fit once (measure
 * the atlas, then one write) instead of re-rasterising at every pixel.
 */
export function placeRosterLabel(
  scene: Phaser.Scene,
  root: Phaser.GameObjects.Container,
  x: number,
  y: number,
  str: string,
  style: CardLabelStyle,
  place?: { depth?: number; maxW?: number; minPx?: number },
): RosterLabelObject {
  const label = rosterLabel(scene, root, x, y, str, style);
  if (place?.depth !== undefined) label.obj.setDepth(place.depth);
  if (place?.maxW !== undefined) {
    const minPx = place.minPx ?? 10;
    fitBox.set(label.obj, { maxW: place.maxW, minPx });
    label.shrink(str, place.maxW, minPx);
  }
  return label.obj;
}

/**
 * Replace a roster label's text. A fitted label shrinks again; an unchanged
 * bitmap run is left alone. An object this module did not create is still
 * written, so a canvas checkbox keeps working.
 */
export function setRosterLabelText(
  obj: { setText(value: string): unknown },
  str: string,
): void {
  const label = byObject.get(obj);
  const fit = label ? fitBox.get(label.obj) : undefined;
  if (label && fit) {
    label.shrink(str, fit.maxW, fit.minPx);
    return;
  }
  if (label) {
    label.setText(str);
    return;
  }
  obj.setText(str);
}
