import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  cancel: null as (() => void) | null,
  resolve: null as (() => void) | null,
  reject: null as ((error: unknown) => void) | null,
  fatal: [] as Array<{ title?: string; onRetry?: () => void }>,
}));

vi.mock("../ui/panels/EndlessModePanel", () => ({
  EndlessModePanel: class {},
}));

vi.mock("../ui/panels/EndlessModePanelLoadingSkeleton", () => ({
  EndlessModePanelLoadingSkeleton: class {
    constructor(_scene: unknown, onCancel: () => void) {
      state.cancel = onCancel;
    }
    destroy(): void {}
    e2eTapTargets(): Record<string, { x: number; y: number }> {
      return {};
    }
  },
}));

vi.mock("./loading/GameAssetLoader", () => ({
  isRosterDataReady: () => false,
  ensureRosterDataReady: () =>
    new Promise<void>((resolve, reject) => {
      state.resolve = resolve;
      state.reject = reject;
    }),
}));

vi.mock("./town/townSetupSceneLifecycle", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("./town/townSetupSceneLifecycle")>();
  return { ...real, closeTownSetupScene: vi.fn() };
});

vi.mock("../ui/panels/FatalErrorPanel", () => ({
  reportFatal: (
    _scene: unknown,
    opts: { title?: string; onRetry?: () => void },
  ) => {
    state.fatal.push(opts);
  },
}));

import { EndlessModeSetupScene } from "./EndlessModeSetupScene";

type PrivateScene = {
  panel: unknown;
  loading: unknown;
  openSetup(store: unknown): void;
  extraTouchDebugRects(): unknown[];
};

describe("EndlessModeSetupScene branch closure", () => {
  it("uses empty fallbacks while no panel is open", () => {
    const scene = new EndlessModeSetupScene();
    const priv = scene as unknown as PrivateScene;

    expect(scene.e2eEndlessInfiniteHpEnabled()).toBe(false);
    expect(scene.e2eEndlessEnemyListScrollState()).toBeNull();
    expect(scene.e2eEndlessSelectedEnemyId()).toBeNull();
    expect(scene.e2eEndlessSelectedEnemyIds()).toEqual([]);
    expect(scene.e2eEndlessRosterEnemyIds()).toEqual([]);
    expect(scene.e2eEndlessEnemyConcurrentCap("grunt")).toBeNull();
    expect(priv.extraTouchDebugRects()).toEqual([]);
  });

  it("does not open the panel after the loading skeleton is cancelled", async () => {
    const scene = new EndlessModeSetupScene();
    const priv = scene as unknown as PrivateScene;
    priv.openSetup({} as never);

    expect(state.cancel).not.toBeNull();
    state.cancel!();
    state.resolve!();
    await Promise.resolve();
    await Promise.resolve();

    expect(priv.panel).toBeNull();
    expect(priv.loading).toBeNull();
  });

  it("ignores a load failure after the loading skeleton is cancelled", async () => {
    const scene = new EndlessModeSetupScene();
    const priv = scene as unknown as PrivateScene;
    priv.openSetup({} as never);

    state.cancel!();
    state.reject!(new Error("offline"));
    await Promise.resolve();
    await Promise.resolve();

    expect(priv.panel).toBeNull();
    expect(priv.loading).toBeNull();
  });

  it("reopens setup from the fatal panel's Retry callback", async () => {
    state.fatal.length = 0;
    const scene = new EndlessModeSetupScene();
    const priv = scene as unknown as PrivateScene;
    priv.openSetup({} as never);

    state.reject!(new Error("offline"));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    const opts = state.fatal.at(-1);
    expect(opts?.title).toBe("Could not load endless roster");
    opts?.onRetry?.();
    expect(priv.loading).not.toBeNull();
  });
});
