import type Phaser from "phaser";
import type { UiFrameName } from "../../content/uiParts";
import { frameTouchButton, setUiFrame } from "../layout/uiFrame";
import { uiTextStyle } from "../layout/uiTextStyle";
import { createTouchButton } from "../touch/touchButton";

/** Colours from the mockup (`hud.css` `.tgl`): label, plain value, on value, gold mode value. */
export const PLATE_TOGGLE_COLORS = {
  caption: "#cdbf9f",
  value: "#fdf6e3",
  on: "#9BF0A8",
  gold: "#F2C75C",
  off: "#a59d8e",
  glow: 0x6fd27f,
  outline: "#0b0806",
} as const;

export type PlateToggleOptions = {
  /** Small caption above the value ("AUTO", "MODE"). */
  caption: string;
  /** Frame while on / off (green enamel vs dark crested plate). */
  onFrame: UiFrameName;
  offFrame: UiFrameName;
  onValueColor: string;
  offValueColor: string;
  /** Soft green glow behind the plate while on (AUTO ON). */
  glowWhenOn: boolean;
  depth: number;
  /** Show only the caption, centered, and indicate state through the style. */
  singleLabel?: boolean;
  singleLabelFontSize?: number;
  tapPadding?: number;
};

export type PlateToggle = {
  container: Phaser.GameObjects.Container;
  /** The big value line ("ON", "MEL"). */
  setLabel: (text: string) => void;
  setOn: (on: boolean) => void;
  getOn: () => boolean;
};

/**
 * Combat toggle as a crested Dark Ages plate: small caption over a bigger value
 * (mockup `defense-hud.html` `.tgl`), green frame + glow while on.
 */
export function createCombatPlateToggle(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  onPress: () => void,
  opts: PlateToggleOptions,
): PlateToggle {
  const btn = createTouchButton(scene, x, y, "", onPress, {
    width: w,
    height: h,
    depth: opts.depth,
    fillColor: 0x1c1714,
    strokeColor: 0x5c4a30,
    tapPadding: opts.tapPadding ?? 8,
  });
  const c = btn.container;
  const frame = frameTouchButton(scene, c, opts.offFrame, w, h);
  // Soft drop-shadow glow (mockup `.tgl.on` 5px green drop-shadow): stacked rounded
  // rects fading out, behind the button fill and the frame.
  const glow = scene.add.graphics().setVisible(false);
  for (const [grow, alpha] of [
    [10, 0.08],
    [7, 0.14],
    [4, 0.22],
  ] as const) {
    glow.fillStyle(PLATE_TOGGLE_COLORS.glow, alpha);
    glow.fillRoundedRect(
      -w / 2 - grow,
      -h / 2 - grow,
      w + grow * 2,
      h + grow * 2,
      6 + grow,
    );
  }
  c.addAt(glow, 0);
  const caption = scene.add
    .text(
      0,
      -h / 2 + 11,
      opts.caption,
      uiTextStyle(scene, {
        fontSize: "12px",
        color: PLATE_TOGGLE_COLORS.caption,
        stroke: PLATE_TOGGLE_COLORS.outline,
        strokeThickness: 3,
      }),
    )
    .setOrigin(0.5);
  const value = scene.add
    .text(
      0,
      h / 2 - 13,
      "",
      uiTextStyle(scene, {
        fontSize: "16px",
        color: opts.offValueColor,
        stroke: PLATE_TOGGLE_COLORS.outline,
        strokeThickness: 3,
      }),
    )
    .setOrigin(0.5);
  c.add([caption, value]);
  if (opts.singleLabel) {
    caption.setVisible(false);
    value.setPosition(0, 0).setFontSize(opts.singleLabelFontSize ?? 18);
    value.setText(opts.caption);
  }

  let on = false;
  let shownValue = "";
  const setOn = (next: boolean) => {
    on = next;
    if (frame) {
      setUiFrame(
        frame,
        next ? opts.onFrame : opts.offFrame,
        -w / 2,
        -h / 2,
        w,
        h,
      );
    }
    glow.setVisible(next && opts.glowWhenOn);
    value.setColor(next ? opts.onValueColor : opts.offValueColor);
    if (opts.singleLabel) {
      // Keep the disabled state visibly dim without changing its label.
      frame?.setAlpha(next ? 1 : 0.65);
      value.setPosition(0, next ? 1 : 0);
    }
  };
  setOn(false);
  return {
    container: c,
    setLabel: (text) => {
      if (text === shownValue) return;
      shownValue = text;
      value.setText(text);
    },
    setOn,
    getOn: () => on,
  };
}

/** Shared appearance of the auto-attack toggle in Defense and Adventure. */
export const AUTO_PLATE_TOGGLE_STYLE = {
  caption: "AUTO",
  onFrame: "btnGreen",
  // Mockup .tgl (off) uses the plain stone da-btn plate, no crest.
  offFrame: "btn",
  onValueColor: PLATE_TOGGLE_COLORS.on,
  offValueColor: PLATE_TOGGLE_COLORS.value,
  glowWhenOn: true,
} as const;

/** Value line for the attack-mode plate (existing short copy). */
export function attackModeValue(mode: string): string {
  if (mode === "melee") return "MEL";
  if (mode === "ranged") return "RNG";
  return "A.COM";
}
