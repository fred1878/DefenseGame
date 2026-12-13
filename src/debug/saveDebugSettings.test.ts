import { afterEach, describe, expect, it, vi } from "vitest";
import { getSfxVolumePercent, setSfxVolumePercent } from "../audio/sfxVolume";
import { getWorldPixelScale } from "../config/worldScale";
import { getDebugWorldTextureFilter } from "../core/render/pixelArtTextures";
import {
  getDebugCameraRoundPixels,
  getDebugRendererRoundPixels,
  getDebugScaleAutoRound,
} from "../core/render/pixelRenderDebug";
import { setActiveSaveSlot } from "../core/save/activeSlot";
import { createNewSave } from "../core/save/GameState";
import { createDefaultSaveDebug } from "../core/save/saveDebug";
import {
  SAVE_VERSION,
  type SaveDebug,
  type SaveGame,
} from "../core/save/saveTypes";
import { saveSlotStorageKey, saveStorageKey } from "../core/save/storageKeys";
import {
  debugDisablePlayerAggro,
  debugInfiniteWallHp,
  debugZeroSpellCooldown,
} from "./debugCombat";
import { debugInfiniteGold, debugInfiniteTalentPoints } from "./debugEconomy";
import { setShowHitboxes, showHitboxes } from "./DebugState";
import {
  applySaveDebugSettings,
  commitLiveDebugSettings,
  readLiveDebugSettings,
} from "./saveDebugSettings";

function fakeRegistry(store: Record<string, unknown> = {}) {
  return {
    get: (key: string) => store[key],
    set: (key: string, value: unknown) => {
      store[key] = value;
    },
  } as Phaser.Data.DataManager;
}

function fakeGame(store: Record<string, unknown> = {}) {
  const registry = fakeRegistry(store);
  const game = {
    registry,
    config: {},
    scale: { autoRound: true },
    scene: {
      scenes: [],
      getScene: () => undefined,
    },
  } as unknown as Phaser.Game;
  return { game, registry };
}

function stubStorage() {
  const items = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
  });
  return items;
}

afterEach(() => {
  setSfxVolumePercent(100);
  vi.unstubAllGlobals();
});

describe("applySaveDebugSettings", () => {
  it("replaces the previous run's debug state with the loaded save", () => {
    const { game } = fakeGame();
    setShowHitboxes(game.registry, true);
    const custom: SaveDebug = {
      ...createDefaultSaveDebug(),
      worldTextureFilter: "hybrid",
      cameraRoundPixels: false,
      rendererRoundPixels: false,
      scaleAutoRound: false,
      worldPixelScale: 1,
      sfxVolumePercent: 25,
      infiniteGold: true,
      infiniteTalentPoints: true,
      zeroSpellCooldown: true,
      disablePlayerAggro: true,
      infiniteWallHp: true,
    };
    applySaveDebugSettings(game, {
      ...custom,
      showHitboxes: true,
      showCombatRanges: true,
    });
    expect(showHitboxes(game.registry)).toBe(true);
    expect(getDebugWorldTextureFilter(game.registry)).toBe("hybrid");
    expect(getDebugCameraRoundPixels(game.registry)).toBe(false);
    expect(getDebugRendererRoundPixels(game.registry)).toBe(false);
    expect(getDebugScaleAutoRound(game.registry)).toBe(false);
    expect(getWorldPixelScale(game.registry)).toBe(1);
    expect(getSfxVolumePercent()).toBe(25);
    expect(debugInfiniteGold(game.registry)).toBe(true);
    expect(debugInfiniteTalentPoints(game.registry)).toBe(true);
    expect(debugZeroSpellCooldown(game.registry)).toBe(true);
    expect(debugDisablePlayerAggro(game.registry)).toBe(true);
    expect(debugInfiniteWallHp(game.registry)).toBe(true);
    expect(game.scale.autoRound).toBe(false);

    applySaveDebugSettings(game, createDefaultSaveDebug());
    expect(showHitboxes(game.registry)).toBe(true);
    expect(getDebugWorldTextureFilter(game.registry)).toBe("nearest");
    expect(getDebugCameraRoundPixels(game.registry)).toBe(true);
    expect(getWorldPixelScale(game.registry)).toBe(2);
    expect(getSfxVolumePercent()).toBe(100);
    expect(debugInfiniteGold(game.registry)).toBe(false);
    expect(debugInfiniteTalentPoints(game.registry)).toBe(false);
    expect(readLiveDebugSettings(game.registry)).toEqual(
      createDefaultSaveDebug(),
    );
  });
});

describe("commitLiveDebugSettings", () => {
  it("patches stored saves in place and leaves gold and night alone", () => {
    const items = stubStorage();
    const autosave = createNewSave();
    autosave.gold = 50;
    autosave.night = 4;
    items.set(
      saveStorageKey(),
      JSON.stringify({ version: SAVE_VERSION, save: autosave }),
    );
    setActiveSaveSlot(2);
    const slot = createNewSave();
    slot.gold = 9;
    slot.night = 2;
    items.set(
      saveSlotStorageKey(2),
      JSON.stringify({ version: SAVE_VERSION, savedAt: 5, save: slot }),
    );

    const shared = createDefaultSaveDebug();
    const live = createNewSave();
    live.gold = 1;
    live.debug = shared;
    const defenseCopy = { ...live };
    const { game, registry } = fakeGame({ save: live });
    setShowHitboxes(registry, true);
    applySaveDebugSettings(game, {
      ...createDefaultSaveDebug(),
      showHitboxes: true,
      showEnemyPaths: true,
      sfxVolumePercent: 50,
      infiniteGold: true,
    });
    commitLiveDebugSettings(registry);

    const storedAuto = JSON.parse(items.get(saveStorageKey()) ?? "{}");
    expect(storedAuto.save.gold).toBe(50);
    expect(storedAuto.save.night).toBe(4);
    expect(storedAuto.save.debug.showHitboxes).toBeUndefined();
    expect(storedAuto.save.debug.showEnemyPaths).toBeUndefined();
    expect(storedAuto.save.debug.sfxVolumePercent).toBe(50);
    expect(storedAuto.save.debug.infiniteGold).toBe(true);
    expect(showHitboxes(registry)).toBe(true);

    const storedSlot = JSON.parse(items.get(saveSlotStorageKey(2)) ?? "{}");
    expect(storedSlot.savedAt).toBe(5);
    expect(storedSlot.save.gold).toBe(9);
    expect(storedSlot.save.debug.showHitboxes).toBeUndefined();
    expect(defenseCopy.debug).toBe(shared);
    expect(defenseCopy.debug).not.toHaveProperty("showHitboxes");
    expect(live.gold).toBe(1);
  });

  it("fills debug on a save that never had it, and skips a non-object blob", () => {
    const items = stubStorage();
    items.set(
      saveStorageKey(),
      JSON.stringify({ version: SAVE_VERSION, save: { night: 2, gold: 3 } }),
    );
    items.set(saveSlotStorageKey(1), "null");
    setActiveSaveSlot(1);
    const live = createNewSave();
    delete (live as Partial<SaveGame>).debug;
    const { game, registry } = fakeGame({ save: live });
    applySaveDebugSettings(game, {
      ...createDefaultSaveDebug(),
      infiniteTalentPoints: true,
    });
    commitLiveDebugSettings(registry);
    expect(live.debug.infiniteTalentPoints).toBe(true);
    const stored = JSON.parse(items.get(saveStorageKey()) ?? "{}");
    expect(stored.save.gold).toBe(3);
    expect(stored.save.debug.infiniteTalentPoints).toBe(true);
    expect(stored.save.debug.showFpsCounter).toBeUndefined();
    expect(items.get(saveSlotStorageKey(1))).toBe("null");
  });

  it("does not patch a newer-version blob or a corrupt one", () => {
    const items = stubStorage();
    const newer = JSON.stringify({
      version: SAVE_VERSION + 1,
      save: { night: 3, gold: 8 },
    });
    items.set(saveStorageKey(), newer);
    items.set(saveSlotStorageKey(0), "{nope");
    setActiveSaveSlot(0);
    const { game, registry } = fakeGame();
    applySaveDebugSettings(game, createDefaultSaveDebug());
    commitLiveDebugSettings(registry);
    expect(items.get(saveStorageKey())).toBe(newer);
    expect(items.get(saveSlotStorageKey(0))).toBe("{nope");
  });
});
