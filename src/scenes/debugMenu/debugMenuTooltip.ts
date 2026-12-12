import type Phaser from "phaser";
import { DEBUG_TOOLTIPS } from "../../debug/debugMenuTooltips";
import { addUiFrame } from "../../ui/layout/uiFrame";
import { C, DEPTH } from "./debugMenuTheme";

/** What the tooltip builder needs from the menu scene. */
export interface TooltipCtx {
  scene: Phaser.Scene;
  label(
    x: number,
    y: number,
    str: string,
    size: number,
    color: string,
  ): Phaser.GameObjects.Text;
}

/** The objects of an open tooltip, and the height it takes up. */
export interface DebugTooltip {
  parts: Phaser.GameObjects.GameObject[];
  height: number;
}

/**
 * Build the tooltip for row `id`, starting at `top`. Returns null when the row
 * has no tooltip text. `onClose` fires when the player taps inside the panel.
 */
export function buildDebugTooltip(
  ctx: TooltipCtx,
  id: string,
  top: number,
  onClose: () => void,
): DebugTooltip | null {
  const tip = DEBUG_TOOLTIPS[id];
  if (!tip) return null;
  const scene = ctx.scene;
  const x = 24;
  const w = scene.scale.width - 48;
  const parts: Phaser.GameObjects.GameObject[] = [];
  const lines: Phaser.GameObjects.Text[] = [];
  let y = top + 20;
  const add = (str: string, color: string, size = 15) => {
    const t = ctx
      .label(x + 22, y, str, size, color)
      .setDepth(DEPTH + 4)
      .setWordWrapWidth(w - 44, true);
    lines.push(t);
    y += (t.height || size + 4) + 8;
    return t;
  };
  add(tip.intro, C.text);
  for (const o of tip.options ?? []) {
    const name = ctx.label(x + 22, y, o.name, 15, C.gold).setDepth(DEPTH + 4);
    const rest = ctx
      .label(x + 22 + (name.width || 0), y, ` - ${o.text}`, 15, C.text)
      .setDepth(DEPTH + 4);
    lines.push(name, rest);
    y += (rest.height || 19) + 8;
  }
  add(tip.footnote, C.muted, 13);
  const height = y - top + 12;
  const bg = scene.add
    .rectangle(x, top, w, height, 0x26241f, 1)
    .setOrigin(0)
    .setScrollFactor(0)
    .setDepth(DEPTH + 3);
  parts.push(bg, ...lines);
  const frame = addUiFrame(scene, "ornate", x, top, w, height);
  if (frame) parts.push(frame.setScrollFactor(0).setDepth(DEPTH + 3.5));
  // Tap inside the tooltip closes it.
  parts.push(
    scene.add
      .rectangle(x + w / 2, top + height / 2, w, height, 0x000000, 0.001)
      .setScrollFactor(0)
      .setDepth(DEPTH + 6)
      .setInteractive()
      .on("pointerup", onClose),
  );
  return { parts, height };
}
