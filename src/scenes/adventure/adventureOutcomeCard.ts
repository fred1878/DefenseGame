import type Phaser from "phaser";
import { GAME } from "../../config";
import { uiSmallLabelShadow, uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE_CSS } from "../../ui/theme/uiPalette";

export type AdventureOutcome = "victory" | "defeat" | "fled";

export type AdventureOutcomeCardInput = {
  outcome: AdventureOutcome;
  activityLabel: string;
  locationLabel: string;
  /** Lines under the title: haul, unlocks, or why the outing ended. */
  lines: readonly string[];
  onDismiss: () => void;
  holdMs?: number;
};

export type AdventureOutcomeCardHandle = {
  dismiss: () => void;
};

const OUTCOME_DEPTH = 520;
const DEFAULT_HOLD_MS = 4500;

const OUTCOME_COPY: Record<
  AdventureOutcome,
  { title: string; color: string; stroke: number }
> = {
  victory: { title: "Victory", color: "#e8c46a", stroke: 0x15803d },
  defeat: { title: "Defeat", color: "#f08a7a", stroke: 0x8f3a32 },
  fled: { title: "Fled", color: PALETTE_CSS.zinc200, stroke: 0xa1a1aa },
};

/** Lines shown on the outcome card for one finished outing. */
export function adventureOutcomeLines(
  outcome: AdventureOutcome,
  haulLine: string,
  unlockedLine: string,
): string[] {
  if (outcome === "victory") {
    const lines = [haulLine || "No loot found."];
    if (unlockedLine) lines.push(unlockedLine);
    return lines;
  }
  if (outcome === "fled") {
    return ["You slipped away. The day is spent, and no rewards were gained."];
  }
  return ["Your hero fell. No rewards were gained."];
}

/**
 * Outcome card shown over the adventure when an outing ends (victory, defeat
 * or Flee). Continues to Town on tap or after a short hold.
 */
export function showAdventureOutcomeCard(
  scene: Phaser.Scene,
  input: AdventureOutcomeCardInput,
): AdventureOutcomeCardHandle {
  const copy = OUTCOME_COPY[input.outcome];
  const cx = GAME.width / 2;
  const cardW = 440;
  const cardH = 300 + Math.max(0, input.lines.length - 1) * 34;
  const cardX = cx - cardW / 2;
  const cardY = Math.round(GAME.height / 2 - cardH / 2);

  const objects: Phaser.GameObjects.GameObject[] = [];
  const scrim = scene.add
    .rectangle(cx, GAME.height / 2, GAME.width, GAME.height, 0x060b09, 0.78)
    .setDepth(OUTCOME_DEPTH)
    .setScrollFactor(0)
    .setInteractive({ useHandCursor: true });
  scrim.setData("testid", "adventure-outcome-card");
  objects.push(scrim);

  const frame = scene.add
    .graphics()
    .setDepth(OUTCOME_DEPTH + 1)
    .setScrollFactor(0);
  frame
    .fillStyle(0x14231b, 0.98)
    .fillRoundedRect(cardX, cardY, cardW, cardH, 22);
  frame
    .lineStyle(2, copy.stroke, 1)
    .strokeRoundedRect(cardX, cardY, cardW, cardH, 22);
  objects.push(frame);

  const text = (
    y: number,
    value: string,
    fontSize: string,
    color: string,
  ): void => {
    objects.push(
      scene.add
        .text(
          cx,
          y,
          value,
          uiTextStyle(scene, {
            fontSize,
            color,
            align: "center",
            wordWrap: { width: cardW - 48 },
            shadow: uiSmallLabelShadow(),
          }),
        )
        .setOrigin(0.5)
        .setDepth(OUTCOME_DEPTH + 2)
        .setScrollFactor(0),
    );
  };

  text(cardY + 52, copy.title.toUpperCase(), "34px", copy.color);
  text(
    cardY + 100,
    `${input.activityLabel} · ${input.locationLabel}`,
    "15px",
    PALETTE_CSS.zinc300,
  );
  input.lines.forEach((line, index) => {
    text(cardY + 160 + index * 34, line, "18px", PALETTE_CSS.zinc100);
  });
  text(cardY + cardH - 34, "Tap to continue", "12px", PALETTE_CSS.zinc400);

  let dismissed = false;
  let timer: Phaser.Time.TimerEvent | null = null;
  const dismiss = (): void => {
    if (dismissed) return;
    dismissed = true;
    timer?.remove(false);
    timer = null;
    for (const obj of objects) if (obj.active) obj.destroy();
    input.onDismiss();
  };
  scrim.once("pointerdown", dismiss);
  if (scene.time?.delayedCall) {
    timer = scene.time.delayedCall(input.holdMs ?? DEFAULT_HOLD_MS, dismiss);
  }
  return { dismiss };
}
