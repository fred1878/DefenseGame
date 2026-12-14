import type Phaser from "phaser";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { uiTextStyle } from "../layout/uiTextStyle";
import {
  layoutBuffTooltipDetail,
  type BuffTooltipDetailSegment,
} from "./buffTooltipDetailLayout";

/**
 * The buff tooltip: a plate under the strip with one buff's name, its live
 * numbers and, once expanded, the full description. The plate itself is the
 * expand control, so the target is everything the plate covers rather than a
 * chip in its corner.
 *
 * It is a pure view — the bar says which buff is open and keeps the plate in
 * step as the strip re-sorts. Sizes are written in the HUD's 390-wide design
 * space and scaled with the rest of it.
 */
export type BuffTooltipInfo = {
  name: string;
  /** The live numbers beside the name: "3/8 · 4s". */
  status: string;
  detail: string;
  /** Optional coloured detail (e.g. debuff potencies); plain `detail` when omitted. */
  detailSegments?: readonly BuffTooltipDetailSegment[];
  detailValueColor?: string;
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

const PAD = scaleUiX(5);
const RADIUS = scaleUiX(4);
/** One name row: the name on the left, the live numbers on the right. */
const ROW_MIN = scaleUiX(14);
const ROW_GAP = scaleUiY(3);
const GAP_BELOW_STRIP = scaleUiY(2);
const COLLAPSED_W = scaleUiX(93);
const EXPANDED_W = scaleUiX(155);
const NAME_FONT_PX = scaleUiX(9);
const STATUS_FONT_PX = scaleUiX(8);
const DETAIL_FONT_PX = scaleUiX(8);
const DETAIL_RUN_COUNT = 14;
const SCREEN_MARGIN = scaleUiX(2);
const PLATE_FILL = 0x1c1714;
const PLATE_BORDER = 0x7a6742;
const NAME_COLOR = "#faf3e4";
const STATUS_COLOR = "#f2c96b";
const DETAIL_COLOR = "#cdbf9f";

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
          fontSize: `${NAME_FONT_PX}px`,
          color: NAME_COLOR,
          fontStyle: "bold",
        }),
      )
      .setOrigin(0, 0.5),
  );
  const status = keep(
    scene.add
      .text(
        0,
        0,
        "",
        uiTextStyle(scene, {
          fontSize: `${STATUS_FONT_PX}px`,
          color: STATUS_COLOR,
          fontStyle: "bold",
        }),
      )
      .setOrigin(1, 0.5),
  );
  const detailStyle = uiTextStyle(scene, {
    fontSize: `${DETAIL_FONT_PX}px`,
    color: DETAIL_COLOR,
    wordWrap: { width: EXPANDED_W - PAD * 2 },
  });
  const detail = keep(scene.add.text(0, 0, "", detailStyle).setOrigin(0, 0));
  const detailRuns: Phaser.GameObjects.Text[] = [detail];
  for (let i = 1; i < DETAIL_RUN_COUNT; i++) {
    detailRuns.push(
      keep(scene.add.text(0, 0, "", detailStyle).setOrigin(0, 0)),
    );
  }
  // The plate is the expand control: a tap anywhere on it toggles the
  // description, and the zone is resized with the plate so the target is the
  // whole thing (an 18 px chip is smaller than a fingertip).
  const toggle = keep(
    scene.add
      .zone(0, 0, COLLAPSED_W, ROW_MIN)
      .setOrigin(0, 0)
      .setInteractive({ useHandCursor: true }),
  );

  let open = false;
  let expanded = false;
  let openId: string | null = null;
  let rect = { x: 0, y: 0, w: COLLAPSED_W, h: PAD * 2 + ROW_MIN };
  let info: BuffTooltipInfo = { name: "", status: "", detail: "" };
  let anchor: BuffTooltipAnchor = { left: 0, top: 0, height: 0 };

  const detailKey = (d: BuffTooltipInfo): string =>
    d.detailSegments
      ? JSON.stringify({
          s: d.detailSegments,
          c: d.detailValueColor ?? "",
        })
      : d.detail;

  const paintDetail = (x: number, y: number, w: number): number => {
    if (info.detailSegments?.length) {
      detail.setVisible(false);
      return layoutBuffTooltipDetail(
        detailRuns,
        info.detailSegments,
        x,
        y,
        w,
        DETAIL_COLOR,
        info.detailValueColor ?? STATUS_COLOR,
        ROW_GAP,
      );
    }
    for (let i = 1; i < detailRuns.length; i++)
      detailRuns[i]!.setVisible(false);
    detail
      .setText(info.detail)
      .setColor(DETAIL_COLOR)
      .setPosition(x, y)
      .setVisible(expanded);
    /* v8 ignore next -- paintDetail is only called from the expanded branch */
    return expanded ? Math.ceil(detail.height) : 0;
  };

  const layout = (): void => {
    const nameW = Math.ceil(name.width);
    const statusW = Math.ceil(status.width);
    const rowH = Math.max(
      ROW_MIN,
      Math.ceil(name.height),
      Math.ceil(status.height),
    );
    // The numbers take the right end of the name row, when there are any.
    const statusRoom = info.status ? statusW + PAD * 2 : 0;
    const baseW = Math.max(COLLAPSED_W, nameW + statusRoom + PAD * 2);
    const w = expanded ? Math.max(EXPANDED_W, baseW) : baseW;
    const screenW = scene.scale.width;
    const x = Math.max(
      SCREEN_MARGIN,
      Math.min(anchor.left, screenW - w - SCREEN_MARGIN),
    );
    const y = anchor.top + anchor.height + GAP_BELOW_STRIP;
    const detailH = expanded
      ? paintDetail(x + PAD, y + PAD + rowH + ROW_GAP, w - PAD * 2)
      : 0;
    if (!expanded) {
      detail.setVisible(false);
      for (let i = 1; i < detailRuns.length; i++) {
        detailRuns[i]!.setVisible(false);
      }
    }
    const h = expanded ? PAD + rowH + ROW_GAP + detailH + PAD : PAD * 2 + rowH;
    rect = { x, y, w, h };

    plate.clear().setVisible(true);
    plate.fillStyle(PLATE_FILL, 0.96);
    plate.fillRoundedRect(x, y, w, h, RADIUS);
    plate.lineStyle(1, PLATE_BORDER, 1);
    plate.strokeRoundedRect(x, y, w, h, RADIUS);
    const rowMid = y + PAD + rowH / 2;
    name.setPosition(x + PAD, rowMid).setVisible(true);
    status.setPosition(x + w - PAD, rowMid).setVisible(true);
    toggle.setPosition(x, y).setSize(w, h).setVisible(true);
  };

  /** Adopt new text and anchor; true when the plate already shows exactly this. */
  const adopt = (next: BuffTooltipInfo, at: BuffTooltipAnchor): boolean => {
    const same =
      open &&
      next.name === info.name &&
      next.status === info.status &&
      detailKey(next) === detailKey(info) &&
      at.left === anchor.left &&
      at.top === anchor.top &&
      at.height === anchor.height;
    if (next.name !== info.name) name.setText(next.name);
    if (next.status !== info.status) status.setText(next.status);
    info = next;
    anchor = at;
    open = true;
    return same;
  };

  toggle.on("pointerdown", () => {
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
