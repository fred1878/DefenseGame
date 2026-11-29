import type Phaser from "phaser";
import { type UiPartName, uiPartKey } from "../../content/uiParts";
import { TOWN_MENU_BUTTON } from "../../ui/layout/screenLayout";
import { addUiFrame, hasUiPart } from "../../ui/layout/uiFrame";
import {
  rerenderTextsWhenFontReady,
  uiTextStyle,
} from "../../ui/layout/uiTextStyle";
import { createTouchButton } from "../../ui/touch/touchButton";

export type TouchButton = ReturnType<typeof createTouchButton>;

const BUTTON_DEPTH = 200;
/** Small tap padding: Talents and Gear sit 12 px apart. */
const TAP_PADDING = 4;
const GOLD_LABEL = "#F2C75C";
/** Vector fallback (Canvas renderer: nine-slice frames do not draw). */
const GOLD_FILL = 0x1f1a14;
const GOLD_STROKE = 0xd4a64a;
const IRON_FILL = 0x12100d;
const IRON_STROKE = 0x6b625a;
const DIM_ALPHA = 0.78;

/** The touch button's vector background (first child), hidden once a frame draws. */
function hideVectorBg(container: Phaser.GameObjects.Container): void {
  const bg = container.list[0] as Phaser.GameObjects.Components.Alpha &
    Phaser.GameObjects.GameObject;
  bg.setAlpha(0);
}

function addIcon(
  scene: Phaser.Scene,
  container: Phaser.GameObjects.Container,
  icon: UiPartName,
  x: number,
  y: number,
  size: number,
): Phaser.GameObjects.Image | null {
  if (!hasUiPart(scene, icon)) return null;
  const img = scene.add.image(x, y, uiPartKey(icon)).setDisplaySize(size, size);
  container.add(img);
  return img;
}

/**
 * Square iron-framed icon button (fullscreen, native update, debug cog). The icon art is
 * 12 px, drawn at 2×. `dim` fades it (debug is discreet; fullscreen on iOS is unavailable).
 */
export function createTownIconButton(
  scene: Phaser.Scene,
  opts: {
    pos: { x: number; y: number };
    size: number;
    icon: UiPartName;
    onTap: () => void;
    activateOn?: "pointerdown" | "pointerup";
    dim?: boolean;
  },
): TouchButton {
  const { size } = opts;
  const btn = createTouchButton(scene, opts.pos.x, opts.pos.y, "", opts.onTap, {
    width: size,
    height: size,
    depth: BUTTON_DEPTH,
    tapPadding: TAP_PADDING,
    fillColor: IRON_FILL,
    strokeColor: IRON_STROKE,
    activateOn: opts.activateOn ?? "pointerdown",
  });
  const c = btn.container;
  const frame = addUiFrame(scene, "slot", -size / 2, -size / 2, size, size);
  if (frame) {
    hideVectorBg(c);
    c.add(frame);
  }
  const icon = addIcon(scene, c, opts.icon, 0, 0, 24);
  if (opts.dim) {
    frame?.setAlpha(DIM_ALPHA);
    icon?.setAlpha(opts.icon === "dg-debug" ? DIM_ALPHA : 0.4);
  }
  return btn;
}

/**
 * Bottom-bar menu button: a gold crested slot with a 16 px icon (2×) and a dark label
 * plate tucked under its right side. Keeps the `createTouchButton` hit box and press feel.
 */
export function createTownMenuButton(
  scene: Phaser.Scene,
  opts: {
    pos: { x: number; y: number };
    width: number;
    label: string;
    icon: UiPartName;
    onTap: () => void;
  },
): TouchButton {
  const { width } = opts;
  const { height, slot } = TOWN_MENU_BUTTON;
  const btn = createTouchButton(scene, opts.pos.x, opts.pos.y, "", opts.onTap, {
    width,
    height,
    depth: BUTTON_DEPTH,
    tapPadding: TAP_PADDING,
    fillColor: GOLD_FILL,
    strokeColor: GOLD_STROKE,
  });
  const c = btn.container;
  const left = -width / 2;
  const top = -height / 2;
  const plateX = left + slot - 10;
  const plate = addUiFrame(
    scene,
    "labelPlate",
    plateX,
    top + 10,
    width - (slot - 10),
    34,
  );
  // The slot's 6 px crest sits inside the 48 px box (frame box starts 6 px down).
  const slotFrame = addUiFrame(
    scene,
    "slotGold",
    left,
    top + 6,
    slot,
    slot - 6,
  );
  if (plate && slotFrame) {
    hideVectorBg(c);
    c.add([plate, slotFrame]);
  } else {
    plate?.destroy();
    slotFrame?.destroy();
  }
  addIcon(scene, c, opts.icon, left + slot / 2, top + slot / 2, 32);
  const label = scene.add
    .text(
      left + (slot + width) / 2 - 2,
      top + 27,
      opts.label,
      uiTextStyle(scene, {
        fontSize: "18px",
        fontStyle: "bold",
        color: GOLD_LABEL,
        stroke: "#0b0908",
        strokeThickness: 4,
      }),
    )
    .setOrigin(0.5, 0.5);
  c.add(label);
  rerenderTextsWhenFontReady('700 18px "Pixelify Sans"', () => [label]);
  return btn;
}
