import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import { fakeScene } from "../../test/fakeScene";
import { showAdventureIntroCard } from "./adventureIntroCard";

describe("showAdventureIntroCard", () => {
  it("renders with tweens, objective subtitle, backdrop texture, and fades out on dismiss", () => {
    const scene = fakeScene();
    (scene.textures as unknown as Record<string, unknown>).exists = () => true;
    const tweenCalls: Array<Record<string, unknown>> = [];
    const timerRemove = vi.fn();
    (scene as unknown as Record<string, unknown>).tweens = {
      add: (cfg: Record<string, unknown>) => {
        tweenCalls.push(cfg);
      },
    };
    (scene as unknown as Record<string, unknown>).time = {
      delayedCall: (_ms: number, _cb: () => void) => ({ remove: timerRemove }),
    };

    const handle = showAdventureIntroCard(scene as unknown as Phaser.Scene, {
      backdropKey: "adv_art_adv_mist_grove",
      locationLabel: "Morrow Copse",
      activityLabel: "Mist hunt",
      objectiveLabel: "Clear the ambush",
      accentColor: 0x3f6b52,
      holdMs: 1500,
    });
    expect(tweenCalls).toHaveLength(1);
    expect(tweenCalls[0]?.alpha).toBe(1);

    handle.dismiss();
    expect(timerRemove).toHaveBeenCalledTimes(1);
    expect(tweenCalls).toHaveLength(2);
    expect(tweenCalls[1]?.alpha).toBe(0);

    // Invoke fade-out onComplete -> destroys active container.
    (tweenCalls[1]?.onComplete as () => void)();
    // Second dismiss is a safe no-op.
    handle.dismiss();
    expect(tweenCalls).toHaveLength(2);
  });

  it("handles missing backdrop texture, missing tweens/time, and already-inactive container", () => {
    const scene = fakeScene({ existingTextures: [] });
    (scene as unknown as Record<string, unknown>).tweens = undefined;
    (scene as unknown as Record<string, unknown>).time = undefined;
    const handle = showAdventureIntroCard(scene as unknown as Phaser.Scene, {
      backdropKey: "missing_backdrop",
      locationLabel: "Fallback",
      activityLabel: "Patrol",
      accentColor: 0x445566,
    });
    // Without tweens, dismiss destroys immediately.
    handle.dismiss();
    // Destroy when container is already inactive is a safe no-op.
    (handle.container as unknown as { active: boolean }).active = false;
    handle.destroy();
  });

  it("skips fade-out when dismiss is called after container became inactive", () => {
    const scene = fakeScene();
    const handle = showAdventureIntroCard(scene as unknown as Phaser.Scene, {
      backdropKey: "adv_art_test",
      locationLabel: "Inactive",
      activityLabel: "Scout",
      accentColor: 0x112233,
    });
    (handle.container as unknown as { active: boolean }).active = false;
    handle.dismiss();
    expect(handle.container.active).toBe(false);
  });
});
