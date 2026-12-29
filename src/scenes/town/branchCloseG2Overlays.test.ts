import { beforeEach, describe, expect, it, vi } from "vitest";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { SaveGame } from "../../core/save/saveTypes";
import { TownOverlays, type TownOverlaysHost } from "./TownOverlays";

const state = vi.hoisted(() => ({
  ready: false,
  nights: [] as Array<{ resolve: () => void; reject: (err: unknown) => void }>,
  overlays: [] as unknown[],
}));

vi.mock("../loading/GameAssetLoader", () => ({
  isTownReachableReady: () => state.ready,
  ensureTownReachableReady: () => Promise.resolve(),
  isNightLaunchReady: () => state.ready,
  ensureNightLaunchReady: () =>
    new Promise<void>((resolve, reject) => {
      state.nights.push({ resolve, reject });
    }),
}));

vi.mock("../../ui/panels/TownDefenseLoadingOverlay", () => ({
  TownDefenseLoadingOverlay: class {
    constructor() {
      state.overlays.push(this);
    }
    destroy(): void {}
  },
}));

const SAVE = {
  gold: 0,
  spellBar: { slots: [], autoCastSpellIds: [] },
  shops: {},
} as unknown as SaveGame;

function host(): TownOverlaysHost {
  return {
    getSave: () => SAVE,
    onSpellBarSorted: vi.fn(),
    onStartEndless: vi.fn(),
    onStartWavePlanner: vi.fn(),
    onLoadSaveSlot: vi.fn(),
    onStartNewSaveSlot: vi.fn(),
    onGearChanged: vi.fn(),
    onShopStockChanged: vi.fn(),
    onWallUpgraded: vi.fn(),
    onFortifyChanged: vi.fn(),
    onFortifyClosed: vi.fn(),
    onDayChanged: vi.fn(),
    onStartNight: vi.fn(),
    onStartAdventure: vi.fn(),
    onStartDefense: vi.fn(),
  };
}

describe("G2 town overlay branches", () => {
  beforeEach(() => {
    state.ready = false;
    state.nights.length = 0;
    state.overlays.length = 0;
  });

  it("reuses one loading overlay when two night transitions wait", async () => {
    const scene = fakeScene();
    scene.registry.set("dataStore", {});
    const overlays = new TownOverlays(asScene(scene), host());
    const first = vi.fn();
    const second = vi.fn();

    overlays.transitionToDefense(first);
    overlays.transitionToDefense(second);

    expect(state.overlays).toHaveLength(1);
    expect(state.nights).toHaveLength(2);

    state.nights[0]!.resolve();
    state.nights[1]!.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });
});
