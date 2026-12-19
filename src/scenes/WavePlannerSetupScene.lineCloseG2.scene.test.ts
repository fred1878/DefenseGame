import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  reject: null as ((error: unknown) => void) | null,
  fatal: [] as Array<{ title?: string; onClose?: () => void }>,
  closed: [] as unknown[],
}));

vi.mock("../ui/panels/WavePlannerPanel", () => ({
  WavePlannerPanel: class {},
}));

vi.mock("./loading/GameAssetLoader", () => ({
  isRosterDataReady: () => false,
  ensureRosterDataReady: () =>
    new Promise<void>((_resolve, reject) => {
      state.reject = reject;
    }),
}));

vi.mock("../ui/panels/FatalErrorPanel", () => ({
  reportFatal: (
    _scene: unknown,
    opts: { title?: string; onClose?: () => void },
  ) => {
    state.fatal.push(opts);
  },
}));

vi.mock("./town/townSetupSceneLifecycle", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("./town/townSetupSceneLifecycle")>();
  return {
    ...real,
    closeTownSetupScene: (scene: unknown, after?: () => void) => {
      state.closed.push(scene);
      after?.();
    },
  };
});

import { WavePlannerSetupScene } from "./WavePlannerSetupScene";

type PrivateScene = {
  openSetup(store: unknown): void;
};

describe("WavePlannerSetupScene failure callbacks", () => {
  it("closes the setup scene from the fatal panel's Close callback", async () => {
    const scene = new WavePlannerSetupScene();
    (scene as unknown as PrivateScene).openSetup({} as never);
    state.reject!(new Error("offline"));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    const opts = state.fatal.at(-1);
    expect(opts?.title).toBe("Could not load the wave planner");
    opts?.onClose?.();
    expect(state.closed).toContain(scene);
  });
});
