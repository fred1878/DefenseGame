import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { fakeScene } from "../../test/fakeScene";
import { showAdventureIntroCard } from "./adventureIntroCard";

describe("showAdventureIntroCard", () => {
  it("renders the backdrop card and dismisses cleanly on tap or timer", () => {
    const scene = fakeScene();
    const timerRemove = vi.fn();
    let timerCb: (() => void) | null = null;
    (scene as unknown as Record<string, unknown>).time = {
      delayedCall: (_ms: number, cb: () => void) => {
        timerCb = cb;
        return { remove: timerRemove };
      },
    };
    const handle = showAdventureIntroCard(scene as unknown as Phaser.Scene, {
      backdropKey: "adv_art_adv_mist_grove",
      locationLabel: "Morrow Copse",
      activityLabel: "Mist hunt",
      accentColor: 0x3f6b52,
    });
    expect(handle.container).toBeDefined();
    expect(timerCb).not.toBeNull();
    handle.dismiss();
    expect(timerRemove).toHaveBeenCalledTimes(1);
    // Second dismiss is a safe no-op.
    handle.dismiss();
    expect(timerRemove).toHaveBeenCalledTimes(1);
  });
});
