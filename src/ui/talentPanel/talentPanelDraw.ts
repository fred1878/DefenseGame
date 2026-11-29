import type Phaser from "phaser";
import { type UiIconName, uiIconFrame } from "../icons/uiIcons";
import { uiTextStyle } from "../layout/uiTextStyle";
import { cssColor } from "./talentPanelTheme";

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
