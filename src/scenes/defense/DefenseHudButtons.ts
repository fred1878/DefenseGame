import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { DEFENSE_UI_DEPTH } from "../../config/renderDepth";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { uiPartKey } from "../../content/uiParts";
import { type UiIconName, uiIconFrame } from "../../ui/icons/uiIcons";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { isE2EEnabled } from "../../e2e/e2eMode";
import { PALETTE } from "../../ui/theme/uiPalette";
import {
  nightReturnButtonPosition,
  type SafeInsets,
} from "../../ui/layout/screenLayout";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../../ui/touch/touchButton";
import { frameTouchButton, hasUiPart } from "../../ui/layout/uiFrame";
import { ACTIVE_ABILITY_BUTTON_SIZE } from "../../ui/hud/ActiveAbilityButton";
import { ALLY_REVIVE_BUTTON_SIZE } from "../../ui/hud/AllyReviveButton";

type HudDebugWindow = typeof window & {
  __HUD_DEBUG__?: Record<string, unknown>;
};

/**
 * E2E mode: write HUD layout probes to `window.__HUD_DEBUG__` (`reset` starts
 * a new object; otherwise fields merge into an existing one).
 */
export function publishHudDebug(
  fields: Record<string, unknown>,
  reset = false,
): void {
  if (!isE2EEnabled() || typeof window === "undefined") return;
  const w = window as HudDebugWindow;
  if (reset) {
    w.__HUD_DEBUG__ = { ...fields };
    return;
  }
  if (w.__HUD_DEBUG__) Object.assign(w.__HUD_DEBUG__, fields);
}

/** Design px: first action-row button, the step between buttons, a wrap row. */
const ACTION_ROW_START_X_PX = 8 + 44;
const ACTION_ROW_STEP_PX = 96;
const ACTION_ROW_WRAP_STEP_PX = 44;
/** Gap kept between the last wrapped button and the pinned revive button. */
const ACTION_ROW_REVIVE_GAP_PX = 8;
/** Inset of the pinned revive button from the safe-area right edge. */
const ACTION_ROW_REVIVE_MARGIN_PX = 8;
/** Widest button the row has to fit (`ActiveAbilityButton`, `AllyReviveButton`). */
const ACTION_BUTTON_WIDTH_PX = Math.max(
  ACTIVE_ABILITY_BUTTON_SIZE.widthPx,
  ALLY_REVIVE_BUTTON_SIZE.widthPx,
);

/** Centre x of Gravecall's RAISE button: pinned to the play area's right edge. */
export function defenseReviveButtonX(
  scene: Phaser.Scene,
  safe: SafeInsets,
): number {
  return (
    scene.scale.width -
    safe.right -
    scaleUiX(ACTION_ROW_REVIVE_MARGIN_PX) -
    scaleUiX(ALLY_REVIVE_BUTTON_SIZE.widthPx) / 2
  );
}

/**
 * Centre of one button in the bottom action row. Slot 2 is the first gear
 * active; slots are left-packed in 96-px steps and wrap upward a row before a
 * button would run under the pinned revive button, so every tap target stays
 * on screen however many actives the gear grants.
 */
export function defenseActionRowPosition(
  scene: Phaser.Scene,
  safe: SafeInsets,
  slot: number,
  baseY: number,
): { x: number; y: number } {
  const half = scaleUiX(ACTION_BUTTON_WIDTH_PX) / 2;
  const startX = safe.left + scaleUiX(ACTION_ROW_START_X_PX);
  const step = scaleUiX(ACTION_ROW_STEP_PX);
  const rightLimit =
    defenseReviveButtonX(scene, safe) -
    half -
    scaleUiX(ACTION_ROW_REVIVE_GAP_PX);
  const perRow = Math.max(
    1,
    Math.floor((rightLimit - startX - half) / step) + 1,
  );
  const index = Math.max(0, slot - 2);
  return {
    x: startX + step * (index % perRow),
    y: baseY - Math.floor(index / perRow) * scaleUiX(ACTION_ROW_WRAP_STEP_PX),
  };
}

/** Round potion / bomb button (gold oval frame) in logical px. */
export const DEFENSE_CONSUMABLE_BUTTON = {
  width: scaleUiX(34),
  height: scaleUiY(43),
  gap: scaleUiX(16),
} as const;

/** Count badge text for a consumable label such as "Potion ×3" ("3"). */
export function consumableBadgeCount(label: string): string {
  return /(\d+)\s*$/.exec(label)?.[1] ?? "";
}

export type DefenseHudActionButtonsInput = {
  scene: Phaser.Scene;
  safe: SafeInsets;
  /** Centre y of the round potion / bomb buttons. */
  rowY: number;
  /** Endless / wave planner: add the "Return to town" leave button. */
  showLeave: boolean;
  onUsePotion: () => void;
  onUseBomb: () => void;
  onLeave?: () => void;
};

/**
 * Round potion / bomb buttons with count badges (bottom-left above the HUD
 * strip, hidden with no charges) and
 * the endless / wave-planner leave button. `addUi` registers each with the UI
 * camera and the stick blockers, in creation order.
 */
export function createDefenseHudActionButtons(
  input: DefenseHudActionButtonsInput,
  addUi: (go: Phaser.GameObjects.Container) => void,
): {
  potionBtn: TouchButtonHandle;
  bombBtn: TouchButtonHandle;
  leaveEndlessBtn: TouchButtonHandle | null;
} {
  const { scene, safe } = input;
  const { width: bw, height: bh, gap } = DEFENSE_CONSUMABLE_BUTTON;
  /**
   * Round icon button with a count badge. `setLabel` takes the usual
   * "Potion ×3" label and shows just the count in the badge.
   */
  const consumableBtn = (
    x: number,
    icon: UiIconName,
    iconTint: number,
    onTap: () => void,
    testId: string,
  ): TouchButtonHandle => {
    const oval = hasUiPart(scene, "gp-oval") ? uiPartKey("gp-oval") : null;
    const btn = createTouchButton(scene, x, input.rowY, "", onTap, {
      width: bw,
      height: bh,
      depth: DEFENSE_UI_DEPTH.hud,
      fillColor: 0x1c1714,
      strokeColor: PALETTE.amber400,
      tapPadding: scaleUiX(6),
      ...(oval ? { frameTextureKey: oval } : {}),
    });
    const iconPx = Math.round(bw * 0.56);
    const f = uiIconFrame(scene, icon, iconPx);
    if (f) {
      btn.container.add(
        scene.add
          .image(0, -scaleUiY(2), f.key, f.frame)
          .setDisplaySize(iconPx, iconPx)
          .setTint(iconTint),
      );
    }
    const r = scaleUiX(9);
    const bx = bw / 2 - r * 0.35;
    const by = bh / 2 - r * 0.55;
    const badge = scene.add
      .circle(bx, by, r, 0x0b0806, 1)
      .setStrokeStyle(2, 0xe8c46a);
    const count = scene.add
      .text(
        bx,
        by,
        "",
        uiTextStyle(scene, {
          fontSize: "14px",
          color: "#fdf6e3",
          stroke: "#0b0806",
          strokeThickness: 2,
        }),
      )
      .setOrigin(0.5);
    btn.container.add([badge, count]);
    btn.container.setData("testid", testId);
    btn.container.setVisible(false);
    addUi(btn.container);
    let shown = "";
    return {
      container: btn.container,
      setLabel: (label) => {
        const n = consumableBadgeCount(label);
        if (n === shown) return;
        shown = n;
        count.setText(n);
      },
    };
  };
  const withClick = (fn: () => void) => () => {
    playUiSfx(scene, "click");
    fn();
  };
  const potionX = safe.left + scaleUiX(8) + bw / 2;
  const potionBtn = consumableBtn(
    potionX,
    "potion",
    0xf26b5e,
    withClick(input.onUsePotion),
    "defense-potion",
  );
  const bombBtn = consumableBtn(
    potionX + bw + gap,
    "bomb",
    0xe8dcc4,
    withClick(input.onUseBomb),
    "defense-bomb",
  );

  let leaveEndlessBtn: TouchButtonHandle | null = null;
  if (input.showLeave) {
    const leaveBtn = nightReturnButtonPosition(scene, safe);
    leaveEndlessBtn = createTouchButton(
      scene,
      leaveBtn.x,
      leaveBtn.y,
      "Return to town",
      withClick(input.onLeave!),
      {
        width: leaveBtn.width,
        height: leaveBtn.height,
        depth: DEFENSE_UI_DEPTH.hudOverlayButton,
        fontSize: `${scaleUiX(14)}px`,
        fillColor: 0x1c1714,
        strokeColor: 0x1c1714,
      },
    );
    frameTouchButton(
      scene,
      leaveEndlessBtn.container,
      "btnDark",
      leaveBtn.width,
      leaveBtn.height,
    );
    leaveEndlessBtn.container.setData("testid", "defense-leave-endless");
    addUi(leaveEndlessBtn.container);
  }
  return { potionBtn, bombBtn, leaveEndlessBtn };
}
