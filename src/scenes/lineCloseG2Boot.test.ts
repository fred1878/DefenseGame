import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  fatal: [] as Array<{ title?: string; onRetry?: () => void }>,
  runQueuedLoader: vi.fn(async () => {
    throw new Error("offline");
  }),
  loadTownBoot: vi.fn(async () => {
    throw new Error("offline");
  }),
}));

vi.mock("phaser", () => ({
  default: {
    Scene: class {
      scene = { restart: vi.fn(), start: vi.fn() };
      game = {};
      registry = {};
    },
  },
}));

vi.mock("./loading/GameAssetLoader", () => ({
  queueMinimalTownBootAssets: vi.fn(),
  runQueuedLoader: state.runQueuedLoader,
}));

vi.mock("../core/data/DataStore", () => ({
  DataStore: class {
    loadTownBoot = state.loadTownBoot;
  },
}));

vi.mock("../ui/panels/FatalErrorPanel", () => ({
  reportFatal: (
    _scene: unknown,
    opts: { title?: string; onRetry?: () => void },
  ) => {
    state.fatal.push(opts);
  },
}));

import { BootScene } from "./BootScene";

describe("BootScene load failure", () => {
  beforeEach(() => {
    state.fatal.length = 0;
    state.runQueuedLoader.mockClear();
    state.loadTownBoot.mockClear();
  });

  it("reports a fatal load error and retries by restarting the scene", async () => {
    const scene = new BootScene();

    await scene.create();

    expect(state.fatal).toHaveLength(1);
    expect(state.fatal[0]?.title).toBe("Failed to load data");
    state.fatal[0]?.onRetry?.();
    const restart = scene.scene.restart as unknown as ReturnType<typeof vi.fn>;
    expect(restart).toHaveBeenCalledOnce();
  });
});
