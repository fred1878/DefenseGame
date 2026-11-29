import type Phaser from "phaser";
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

/**
 * Center x of one button in the bottom-left action row (potion, bomb, then
 * a gear active ability), so HUD pieces can share the spacing.
 */
export function defenseActionRowX(safe: SafeInsets, slot = 0): number {
  return safe.left + scaleUiX(8 + 44) + scaleUiX(96) * slot;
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
  onLeave: () => void;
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
  const potionX = safe.left + scaleUiX(8) + bw / 2;
  const potionBtn = consumableBtn(
    potionX,
    "potion",
    0xf26b5e,
    input.onUsePotion,
    "defense-potion",
  );
  const bombBtn = consumableBtn(
    potionX + bw + gap,
    "bomb",
    0xe8dcc4,
    input.onUseBomb,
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
      input.onLeave,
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
