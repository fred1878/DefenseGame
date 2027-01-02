import type Phaser from "phaser";
import { lineWidth } from "../../ui/gearPanel/labelAtlas/labelFit";

const MIN_FONT_PX = 11;

/** Keep the objective on one line: shrink a little, then end with an ellipsis. */
export function setAdventureObjectiveText(
  label: Phaser.GameObjects.Text,
  text: string,
  maxWidth: number,
  fontPx: number,
): void {
  const measure = (value: string): number =>
    lineWidth(label, value) ?? label.setText(value).width;
  let font = fontPx;
  label.setFontSize(font);
  let width = measure(text);
  if (width > maxWidth) {
    font = Math.max(MIN_FONT_PX, Math.floor((font * maxWidth) / width));
    label.setFontSize(font);
    width = measure(text);
    while (width > maxWidth && font > MIN_FONT_PX) {
      font -= 1;
      label.setFontSize(font);
      width = measure(text);
    }
  }

  let shown = text;
  if (width > maxWidth) {
    const chars = Array.from(text);
    let lo = 0;
    let hi = chars.length;
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      const candidate = `${chars.slice(0, mid).join("").trimEnd()}…`;
      if (measure(candidate) <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    shown = `${chars.slice(0, lo).join("").trimEnd()}…`;
  }
  label.setText(shown);
}
