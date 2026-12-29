import type Phaser from "phaser";
import { GAME } from "../../config";
import { uiSmallLabelShadow, uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE, PALETTE_CSS } from "../../ui/theme/uiPalette";
import { ADVENTURE_MAP_RECT as MAP } from "./adventureLayout";

export type AdventureIntroCardInput = {
  backdropKey: string;
  locationLabel: string;
  activityLabel: string;
  objectiveLabel?: string | undefined;
  accentColor: number;
  holdMs?: number;
};

export type AdventureIntroCardHandle = {
  container: Phaser.GameObjects.Container;
  dismiss: () => void;
  destroy: () => void;
};

const INTRO_DEPTH = 300;
const FADE_IN_MS = 180;
const DEFAULT_HOLD_MS = 2000;
const FADE_OUT_MS = 380;

/**
 * Full-width scenic intro card shown briefly over the adventure map on entry.
 * Displays the map's wide WebP backdrop with location/activity copy, then fades
 * out automatically or immediately on tap. Does not cover the bottom HUD.
 */
export function showAdventureIntroCard(
  scene: Phaser.Scene,
  input: AdventureIntroCardInput,
): AdventureIntroCardHandle {
  const cx = GAME.width / 2;
  const cardW = GAME.width - 24;
  const cardH = 412;
  const cardX = 12;
  const cardY = Math.round(MAP.y + (MAP.h - cardH) / 2);

  const container = scene.add
    .container(0, 0)
    .setDepth(INTRO_DEPTH)
    .setAlpha(0)
    .setScrollFactor(0);

  // Dim scrim over the map stage only (leaves bottom combat HUD unobstructed).
  const scrim = scene.add
    .rectangle(
      MAP.x + MAP.w / 2,
      MAP.y + MAP.h / 2,
      MAP.w,
      MAP.h,
      0x060b09,
      0.72,
    )
    .setInteractive({ useHandCursor: true });
  scrim.setData("testid", "adventure-intro-card");
  container.add(scrim);

  const frame = scene.add.graphics();
  frame
    .fillStyle(0x111c17, 0.96)
    .fillRoundedRect(cardX, cardY, cardW, cardH, 20);
  frame
    .lineStyle(2, input.accentColor, 0.95)
    .strokeRoundedRect(cardX, cardY, cardW, cardH, 20);
  container.add(frame);

  const imgPad = 14;
  const imgW = cardW - imgPad * 2;
  const imgH = 264;
  const imgCx = cx;
  const imgCy = cardY + imgPad + imgH / 2;

  if (scene.textures.exists(input.backdropKey)) {
    const img = scene.add.image(imgCx, imgCy, input.backdropKey);
    const scale = Math.min(imgW / img.width, imgH / img.height);
    img.setScale(scale);
    container.add(img);
  }

  const imgBorder = scene.add.graphics();
  imgBorder
    .lineStyle(2, PALETTE.zinc700, 0.9)
    .strokeRoundedRect(cardX + imgPad, cardY + imgPad, imgW, imgH, 12);
  container.add(imgBorder);

  const titleY = cardY + imgPad + imgH + 28;
  const title = scene.add
    .text(
      cx,
      titleY,
      input.locationLabel,
      uiTextStyle(scene, {
        fontSize: "24px",
        color: "#e8c46a",
        align: "center",
        shadow: uiSmallLabelShadow(),
      }),
    )
    .setOrigin(0.5);
  container.add(title);

  const subtitleText = input.objectiveLabel
    ? `${input.activityLabel} · ${input.objectiveLabel}`
    : input.activityLabel;
  const subtitle = scene.add
    .text(
      cx,
      titleY + 30,
      subtitleText,
      uiTextStyle(scene, {
        fontSize: "14px",
        color: PALETTE_CSS.zinc200,
        align: "center",
        wordWrap: { width: cardW - 40 },
      }),
    )
    .setOrigin(0.5);
  container.add(subtitle);

  const hint = scene.add
    .text(
      cx,
      cardY + cardH - 22,
      "Tap to continue",
      uiTextStyle(scene, {
        fontSize: "12px",
        color: PALETTE_CSS.zinc400,
        align: "center",
      }),
    )
    .setOrigin(0.5);
  container.add(hint);

  let dismissed = false;
  let holdTimer: Phaser.Time.TimerEvent | null = null;

  const destroy = (): void => {
    dismissed = true;
    holdTimer?.remove(false);
    holdTimer = null;
    if (container.active) container.destroy();
  };

  const dismiss = (): void => {
    if (dismissed) return;
    dismissed = true;
    holdTimer?.remove(false);
    holdTimer = null;
    if (!container.active) return;
    if (scene.tweens?.add) {
      scene.tweens.add({
        targets: container,
        alpha: 0,
        duration: FADE_OUT_MS,
        ease: "Sine.easeOut",
        onComplete: destroy,
      });
    } else {
      destroy();
    }
  };

  scrim.once("pointerdown", dismiss);

  if (scene.tweens?.add) {
    scene.tweens.add({
      targets: container,
      alpha: 1,
      duration: FADE_IN_MS,
      ease: "Sine.easeIn",
    });
  } else {
    container.setAlpha(1);
  }

  const holdMs = input.holdMs ?? DEFAULT_HOLD_MS;
  if (scene.time?.delayedCall) {
    holdTimer = scene.time.delayedCall(FADE_IN_MS + holdMs, dismiss);
  }

  return { container, dismiss, destroy };
}
