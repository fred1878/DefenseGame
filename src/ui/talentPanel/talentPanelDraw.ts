import type Phaser from "phaser";
import { cardAtlasHasGlyphs } from "../gearPanel/cardLabelAtlas";
import { type UiIconName, uiIconFrame } from "../icons/uiIcons";
import { uiTextStyle } from "../layout/uiTextStyle";
import { rosterLabel } from "../panels/rosterLabels";
import { cssColor } from "./talentPanelTheme";

/** A talent label: atlas bitmap when every glyph fits, otherwise a canvas text. */
export type TalentLabel =
  | Phaser.GameObjects.Text
  | Phaser.GameObjects.BitmapText;

/**
 * Single-line labels draw from the shared glyph atlas. Wrapped copy and any
 * string the atlas cannot draw stay canvas text, which is the only object
 * that can wrap or fall back to a system glyph.
 */
export function addTalentLabel(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  value: string,
  size: number,
  color: string | number,
  extra: Phaser.Types.GameObjects.Text.TextStyle = {},
): { obj: TalentLabel; canvas: boolean } {
  const canBake =
    typeof document !== "undefined" &&
    typeof document.createElement === "function";
  if (!canBake || extra.wordWrap || !cardAtlasHasGlyphs(value)) {
    return {
      obj: addText(scene, layer, x, y, value, size, color, extra),
      canvas: true,
    };
  }
  const made = rosterLabel(scene, layer, x, y, value, {
    size,
    color: cssColor(color),
    bold: extra.fontStyle === "bold",
    originX: 0,
    originY: 0,
  });
  layer.add(made.obj);
  return { obj: made.obj, canvas: !made.bitmap };
}

/** Text into `layer`: theme colours may be ints, text styles want CSS. */
export function addText(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  value: string,
  size: number,
  color: string | number,
  extra: Phaser.Types.GameObjects.Text.TextStyle = {},
): Phaser.GameObjects.Text {
  const t = scene.add.text(
    x,
    y,
    value,
    uiTextStyle(scene, {
      fontSize: `${size}px`,
      color: cssColor(color),
      ...extra,
    }),
  );
  layer.add(t);
  return t;
}

/** Icon into `layer`; null when that icon part has not loaded. */
export function addIcon(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  name: string,
  size: number,
  tint: number,
  alpha = 1,
): Phaser.GameObjects.Image | null {
  const frame = uiIconFrame(scene, name as UiIconName, size);
  if (!frame) return null;
  const img = scene.add
    .image(x, y, frame.key, frame.frame)
    .setDisplaySize(size, size)
    .setTint(tint)
    .setAlpha(alpha);
  layer.add(img);
  return img;
}
