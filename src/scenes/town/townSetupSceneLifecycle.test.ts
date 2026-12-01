import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { pumpPausedTownPrefetch } from "./townSetupSceneLifecycle";

function town({ paused, loading }: { paused: boolean; loading: boolean }) {
  const update = vi.fn();
  const scene = {
    scene: {
      key: "Town",
      isPaused: vi.fn((key: string) => paused && key === "Town"),
    },
    load: { isLoading: vi.fn(() => loading), update },
  } as unknown as Phaser.Scene;
  return { scene, update };
}

describe("pumpPausedTownPrefetch", () => {
  it("refills a paused Town's loader while the prefetch is still running", () => {
    const { scene, update } = town({ paused: true, loading: true });
    pumpPausedTownPrefetch(scene);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("leaves a running Town to its own loader update", () => {
    const { scene, update } = town({ paused: false, loading: true });
    pumpPausedTownPrefetch(scene);
    expect(update).not.toHaveBeenCalled();
  });

  it("does nothing once the prefetch has finished", () => {
    const { scene, update } = town({ paused: true, loading: false });
    pumpPausedTownPrefetch(scene);
    expect(update).not.toHaveBeenCalled();
  });
});
