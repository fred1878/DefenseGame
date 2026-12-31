import { describe, expect, it } from "vitest";
import {
  DEFENSE_ASSETS_READY_KEY,
  DEFENSE_FX_READY_KEY,
  ensureFortifyReady,
  ensureNightLaunchReady,
  ensureNightReady,
  ensureTownReachableReady,
  isFortifyReady,
  isNightLaunchReady,
  isNightReady,
  isTownReachableReady,
  TOWN_FLUFF_READY_KEY,
  TOWN_SFX_READY_KEY,
} from "./GameAssetLoader";
import type { DataStore } from "../../core/data/DataStore";

function mockGame(
  registry: Record<string, unknown>,
  scenes: { defense?: boolean; debugMenu?: boolean },
) {
  return {
    registry: {
      get: (k: string) => registry[k],
      set: (k: string, v: unknown) => {
        registry[k] = v;
      },
    },
    scene: {
      getScene: (key: string) => {
        if (key === "Defense" && scenes.defense) return {};
        if (key === "DebugMenu" && scenes.debugMenu) return {};
        return null;
      },
    },
  } as unknown as Phaser.Game;
}

function mockScene(game: Phaser.Game) {
  return { game } as unknown as Phaser.Scene;
}

describe("isNightReady", () => {
  it("is false until fluff, defense assets, data, and Defense scene are ready", () => {
    const registry: Record<string, unknown> = {};
    const store = { defenseDataReady: false } as DataStore;
    const game = mockGame(registry, {});
    expect(isNightReady(game, store)).toBe(false);

    registry[TOWN_FLUFF_READY_KEY] = true;
    registry[DEFENSE_ASSETS_READY_KEY] = true;
    store.defenseDataReady = true;
    expect(isNightReady(game, store)).toBe(false);

    const gameReady = mockGame(registry, { defense: true });
    expect(isNightReady(gameReady, store)).toBe(true);
  });

  it("does not wait for the deferred FX sheets or the SFX decode", () => {
    const registry: Record<string, unknown> = {
      [TOWN_FLUFF_READY_KEY]: true,
      [DEFENSE_ASSETS_READY_KEY]: true,
    };
    const store = { defenseDataReady: true } as DataStore;
    expect(isNightReady(mockGame(registry, { defense: true }), store)).toBe(
      true,
    );
    // Everything launchable from Town still needs both.
    expect(
      isTownReachableReady(
        mockGame(registry, { defense: true, debugMenu: true }),
        store,
      ),
    ).toBe(false);
    registry[TOWN_SFX_READY_KEY] = true;
    expect(
      isTownReachableReady(
        mockGame(registry, { defense: true, debugMenu: true }),
        store,
      ),
    ).toBe(false);
  });

  it("isTownReachableReady also requires the FX, SFX and DebugMenu", () => {
    const registry: Record<string, unknown> = {
      [TOWN_FLUFF_READY_KEY]: true,
      [DEFENSE_ASSETS_READY_KEY]: true,
      [TOWN_SFX_READY_KEY]: true,
      [DEFENSE_FX_READY_KEY]: true,
    };
    const store = { defenseDataReady: true } as DataStore;
    expect(
      isTownReachableReady(mockGame(registry, { defense: true }), store),
    ).toBe(false);
    expect(
      isTownReachableReady(
        mockGame(registry, { defense: true, debugMenu: true }),
        store,
      ),
    ).toBe(true);
  });
});

describe("isFortifyReady", () => {
  it("needs only the town icons, field art and defense data", () => {
    const registry: Record<string, unknown> = {
      [TOWN_FLUFF_READY_KEY]: true,
      [DEFENSE_ASSETS_READY_KEY]: true,
    };
    const store = { defenseDataReady: true } as DataStore;
    // No Defense/DebugMenu scene, SFX or FX: Fortify draws none of them.
    expect(isFortifyReady(mockGame(registry, {}), store)).toBe(true);

    store.defenseDataReady = false;
    expect(isFortifyReady(mockGame(registry, {}), store)).toBe(false);
    store.defenseDataReady = true;
    delete registry[TOWN_FLUFF_READY_KEY];
    expect(isFortifyReady(mockGame(registry, {}), store)).toBe(false);
  });

  it("ensureFortifyReady resolves immediately when Fortify is ready", async () => {
    const registry: Record<string, unknown> = {
      [TOWN_FLUFF_READY_KEY]: true,
      [DEFENSE_ASSETS_READY_KEY]: true,
    };
    const store = { defenseDataReady: true } as DataStore;
    const scene = mockScene(mockGame(registry, {}));
    await expect(ensureFortifyReady(scene, store)).resolves.toBeUndefined();
  });
});

describe("ensureNightReady fast path", () => {
  it("resolves immediately when night is already ready", async () => {
    const registry: Record<string, unknown> = {
      [TOWN_FLUFF_READY_KEY]: true,
      [DEFENSE_ASSETS_READY_KEY]: true,
      [TOWN_SFX_READY_KEY]: true,
      [DEFENSE_FX_READY_KEY]: true,
    };
    const store = { defenseDataReady: true } as DataStore;
    const game = mockGame(registry, { defense: true, debugMenu: true });
    const scene = mockScene(game);
    await expect(ensureNightReady(scene, store)).resolves.toBeUndefined();
    await expect(
      ensureTownReachableReady(scene, store),
    ).resolves.toBeUndefined();
  });
});

describe("isNightLaunchReady", () => {
  it("also needs the deferred FX sheets and SFX, but not the DebugMenu", async () => {
    const registry: Record<string, unknown> = {
      [TOWN_FLUFF_READY_KEY]: true,
      [DEFENSE_ASSETS_READY_KEY]: true,
    };
    const store = { defenseDataReady: true } as DataStore;
    const game = mockGame(registry, { defense: true });
    expect(isNightLaunchReady(game, store)).toBe(false);
    registry[TOWN_SFX_READY_KEY] = true;
    expect(isNightLaunchReady(game, store)).toBe(false);
    registry[DEFENSE_FX_READY_KEY] = true;
    expect(isNightLaunchReady(game, store)).toBe(true);
    await expect(
      ensureNightLaunchReady(mockScene(game), store),
    ).resolves.toBeUndefined();
  });
});
