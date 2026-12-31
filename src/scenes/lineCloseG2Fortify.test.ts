import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  fatal: [] as Array<{
    title?: string;
    onRetry?: () => void;
    onClose?: () => void;
  }>,
}));

vi.mock("phaser", () => ({
  default: {
    Scene: class {},
  },
}));

vi.mock("../input/inputTuning", () => ({
  configureSceneInput: () => undefined,
}));

vi.mock("./loading/GameAssetLoader", () => ({
  isFortifyReady: () => false,
  ensureFortifyReady: () => Promise.reject(new Error("offline")),
}));

vi.mock("../ui/panels/FatalErrorPanel", () => ({
  reportFatal: (
    _scene: unknown,
    opts: { title?: string; onRetry?: () => void; onClose?: () => void },
  ) => {
    state.fatal.push(opts);
  },
}));

import { FortifyScene } from "./FortifyScene";

describe("FortifyScene load failure", () => {
  it("reports a failed prefetch and wires Retry and Close", async () => {
    const scene = new FortifyScene();
    const launch = {
      getSave: vi.fn(),
      onSaveChanged: vi.fn(),
      onClose: vi.fn(),
    };
    const restart = vi.fn();
    Object.assign(scene, {
      launch,
      registry: { get: () => undefined, set: () => undefined },
      scene: {
        key: "TownFortify",
        restart,
        stop: vi.fn(),
        get: () => null,
        isActive: () => true,
      },
      game: {},
      events: { once: vi.fn() },
    });

    scene.create();

    await vi.waitFor(() => expect(state.fatal).toHaveLength(1));
    expect(state.fatal[0]?.title).toBe("Could not load Fortify");

    state.fatal[0]?.onRetry?.();
    expect(restart).toHaveBeenCalledWith(launch);

    state.fatal[0]?.onClose?.();
    expect(launch.onClose).toHaveBeenCalledOnce();
  });
});
