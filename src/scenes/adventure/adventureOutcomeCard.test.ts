import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { fakeScene } from "../../test/fakeScene";
import {
  adventureOutcomeLines,
  showAdventureOutcomeCard,
} from "./adventureOutcomeCard";

describe("adventureOutcomeLines", () => {
  it("lists the haul and unlocks on victory, with a fallback when empty", () => {
    expect(adventureOutcomeLines("victory", "Haul: +20g · 1 item", "")).toEqual(
      ["Haul: +20g · 1 item"],
    );
    expect(adventureOutcomeLines("victory", "", "Unlocked: Banner")).toEqual([
      "No loot found.",
      "Unlocked: Banner",
    ]);
  });

  it("explains defeat and fleeing", () => {
    expect(adventureOutcomeLines("defeat", "", "")[0]).toMatch(/fell/);
    expect(adventureOutcomeLines("fled", "", "")[0]).toMatch(/slipped away/);
  });
});

describe("showAdventureOutcomeCard", () => {
  function setup() {
    const scene = fakeScene();
    let timerCb: (() => void) | null = null;
    const timerRemove = vi.fn();
    (scene as unknown as Record<string, unknown>).time = {
      delayedCall: (_ms: number, cb: () => void) => {
        timerCb = cb;
        return { remove: timerRemove };
      },
    };
    return { scene, fire: () => timerCb?.(), timerRemove };
  }

  it("continues once on tap, and ignores the later hold timer", () => {
    const { scene, fire, timerRemove } = setup();
    const onDismiss = vi.fn();
    showAdventureOutcomeCard(scene as unknown as Phaser.Scene, {
      outcome: "victory",
      activityLabel: "Mist hunt",
      locationLabel: "Morrow Copse",
      lines: ["Haul: +20g", "Unlocked: Banner"],
      onDismiss,
    });
    const card = (
      scene as unknown as {
        made: (
          kind: string,
        ) => (Phaser.GameObjects.GameObject & { emit(e: string): void })[];
      }
    ).made("rectangle")[0]!;
    expect(card).toBeDefined();
    card.emit("pointerdown");
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(timerRemove).toHaveBeenCalledTimes(1);
    fire();
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("continues after the hold, and works without a timer", () => {
    const { scene, fire } = setup();
    const onDismiss = vi.fn();
    showAdventureOutcomeCard(scene as unknown as Phaser.Scene, {
      outcome: "defeat",
      activityLabel: "Mist hunt",
      locationLabel: "Morrow Copse",
      lines: ["Your hero fell."],
      onDismiss,
      holdMs: 1000,
    });
    fire();
    expect(onDismiss).toHaveBeenCalledTimes(1);

    const bare = fakeScene();
    (bare as unknown as Record<string, unknown>).time = undefined;
    const handle = showAdventureOutcomeCard(bare as unknown as Phaser.Scene, {
      outcome: "fled",
      activityLabel: "Mist hunt",
      locationLabel: "Morrow Copse",
      lines: [],
      onDismiss,
    });
    handle.dismiss();
    handle.dismiss();
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });
});
