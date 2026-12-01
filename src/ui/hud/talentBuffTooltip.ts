import type Phaser from "phaser";
import { uiTextStyle } from "../layout/uiTextStyle";

/**
 * The buff tooltip: a small plate under the strip with one buff's name and a
 * `+` chip that expands it to the full description. It is a pure view — the bar
 * says which buff is open and keeps the plate in step as the strip re-sorts.
 */
export type BuffTooltipInfo = {
  name: string;
  detail: string;
};

/** The strip the tooltip hangs under, in logical px. */
export type BuffTooltipAnchor = {
  left: number;
  top: number;
  /** Tile plus the duration line, so the timers are never covered. */
  height: number;
};

export type TalentBuffTooltip = {
  roots: Phaser.GameObjects.GameObject[];
  isOpen: () => boolean;
  /** The buff the plate is showing, or null while it is closed. */
  openId: () => string | null;
  /** True while `x, y` is on the plate (keeps taps on the plate open). */
  occupies: (x: number, y: number) => boolean;
  open: (id: string, info: BuffTooltipInfo, anchor: BuffTooltipAnchor) => void;
  /** Follow the open buff: re-anchor and re-label it, keeping its expansion. */
  sync: (info: BuffTooltipInfo, anchor: BuffTooltipAnchor) => void;
  close: () => void;
};

const PAD = 7;
const RADIUS = 5;
/** Expand chip edge, and the row it shares with the name. */
const CHIP = 18;
const GAP_BELOW_STRIP = 3;
const COLLAPSED_W = 128;
const EXPANDED_W = 214;
const PLATE_FILL = 0x1c1714;
const PLATE_BORDER = 0x7a6742;
const CHIP_FILL = 0x2b211a;
const NAME_COLOR = "#faf3e4";
const DETAIL_COLOR = "#cdbf9f";
const GLYPH_COLOR = "#f2c96b";

export function createTalentBuffTooltip(
  scene: Phaser.Scene,
  depth = 300,
  registerUi?: (go: Phaser.GameObjects.GameObject) => void,
): TalentBuffTooltip {
  const roots: Phaser.GameObjects.GameObject[] = [];
  const keep = <T extends Phaser.GameObjects.GameObject>(go: T): T => {
    (
      go as unknown as Phaser.GameObjects.Components.ScrollFactor
    ).setScrollFactor?.(0);
    (go as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(depth);
    registerUi?.(go);
    roots.push(go);
    return go;
  };

  const plate = keep(scene.add.graphics());
  const name = keep(
    scene.add
      .text(
        0,
        0,
        "",
        uiTextStyle(scene, {
          fontSize: "12px",
          color: NAME_COLOR,
          fontStyle: "bold",
        }),
      )
      .setOrigin(0, 0.5),
  );
  const detail = keep(
    scene.add
      .text(
        0,
        0,
        "",
        uiTextStyle(scene, {
          fontSize: "11px",
          color: DETAIL_COLOR,
          wordWrap: { width: EXPANDED_W - PAD * 2 },
        }),
      )
      .setOrigin(0, 0),
  );
  const chip = keep(
    scene.add
      .rectangle(0, 0, CHIP, CHIP, CHIP_FILL, 1)
      .setOrigin(0, 0)
      .setStrokeStyle(1, PLATE_BORDER, 1)
      .setInteractive({ useHandCursor: true }),
  );
  const glyph = keep(
    scene.add
      .text(
        0,
        0,
        "+",
        uiTextStyle(scene, {
          fontSize: "13px",
          color: GLYPH_COLOR,
          fontStyle: "bold",
        }),
      )
      .setOrigin(0.5),
  );

  let open = false;
  let expanded = false;
  let openId: string | null = null;
  let rect = { x: 0, y: 0, w: COLLAPSED_W, h: CHIP + PAD * 2 };
  let info: BuffTooltipInfo = { name: "", detail: "" };
  let anchor: BuffTooltipAnchor = { left: 0, top: 0, height: 0 };

  const layout = (): void => {
    const nameW = Math.ceil(name.width);
    const nameH = Math.max(CHIP, Math.ceil(name.height));
    const baseW = Math.max(COLLAPSED_W, nameW + PAD * 3 + CHIP);
    const w = expanded ? Math.max(EXPANDED_W, baseW) : baseW;
    const h = expanded
      ? PAD + nameH + 4 + Math.ceil(detail.height) + PAD
      : PAD * 2 + nameH;
    const screenW = scene.scale.width;
    const x = Math.max(2, Math.min(anchor.left, screenW - w - 2));
    const y = anchor.top + anchor.height + GAP_BELOW_STRIP;
    rect = { x, y, w, h };

    plate.clear().setVisible(true);
    plate.fillStyle(PLATE_FILL, 0.96);
    plate.fillRoundedRect(x, y, w, h, RADIUS);
    plate.lineStyle(1, PLATE_BORDER, 1);
    plate.strokeRoundedRect(x, y, w, h, RADIUS);
    name.setPosition(x + PAD, y + PAD + nameH / 2).setVisible(true);
    chip.setPosition(x + w - PAD - CHIP, y + PAD).setVisible(true);
    glyph
      .setText(expanded ? "-" : "+")
      .setPosition(x + w - PAD - CHIP / 2, y + PAD + CHIP / 2)
      .setVisible(true);
    detail.setPosition(x + PAD, y + PAD + nameH + 4).setVisible(expanded);
  };

  /** Adopt new text and anchor; true when the plate already shows exactly this. */
  const adopt = (next: BuffTooltipInfo, at: BuffTooltipAnchor): boolean => {
    const same =
      open &&
      next.name === info.name &&
      next.detail === info.detail &&
      at.left === anchor.left &&
      at.top === anchor.top &&
      at.height === anchor.height;
    if (next.name !== info.name) name.setText(next.name);
    if (next.detail !== info.detail) detail.setText(next.detail);
    info = next;
    anchor = at;
    open = true;
    return same;
  };

  chip.on("pointerdown", () => {
    if (!open) return;
    expanded = !expanded;
    layout();
  });

  const close = (): void => {
    open = false;
    expanded = false;
    openId = null;
    for (const root of roots) {
      (root as unknown as Phaser.GameObjects.Components.Visible).setVisible?.(
        false,
      );
    }
  };
  close();

  return {
    roots,
    isOpen: () => open,
    openId: () => openId,
    occupies: (x, y) =>
      open &&
      x >= rect.x &&
      x <= rect.x + rect.w &&
      y >= rect.y &&
      y <= rect.y + rect.h,
    open: (id, next, at) => {
      openId = id;
      expanded = false;
      // Opening always redraws: the plate was hidden and starts collapsed.
      adopt(next, at);
      layout();
    },
    sync: (next, at) => {
      if (!adopt(next, at)) layout();
    },
    close,
  };
}
