import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Phaser from "phaser";
import {
  BATCH_TIMEOUT_MS,
  DEFENSE_ASSETS_READY_KEY,
  DEFENSE_FX_READY_KEY,
  OPTIONAL_ASSET_RETRY_MS,
  TOWN_FLUFF_READY_KEY,
  TOWN_SFX_READY_KEY,
  WAKE_STALL_GRACE_MS,
  clearDeferredAssetFailures,
  failedDeferredAssetKeys,
  retryFailedOptionalAssets,
  ensureDefenseAssetsLoaded,
  ensureDefenseFxLoaded,
  ensureFortifyReady,
  ensureNightExtras,
  ensureNightLaunchReady,
  ensureRosterDataReady,
  ensureTownFluffLoaded,
  ensureTownInteriorArt,
  ensureTownReachableReady,
  ensureNightReady,
  ensureTownSfxLoaded,
  isTownInteriorArtReady,
  isRosterDataReady,
  queueDefenseBootAssets,
  queueDefenseFxAssets,
  queueMinimalTownBootAssets,
  queueSfxAssets,
  queueTownIconAssets,
  resetGameAssetLoaderForTests,
  runQueuedLoader,
} from "./GameAssetLoader";
import type { DataStore } from "../../core/data/DataStore";
import { ENEMY_SPRITE_SHEET_ASSETS } from "../../content/enemySpriteSheets";
import { PLAYER_SPRITE_SHEET_ASSETS } from "../../content/playerSpriteSheets";
import { CONTRACT_ALLY_SPRITE_SHEET_ASSETS } from "../../content/contractAllySprites";
import { PITCH_SPOUTS_SHEET_ASSETS } from "../../content/pitchSpoutsAssets";
import { BEACON_FLARE_SHEET_ASSETS } from "../../content/beaconFlareAssets";
import { RALLYING_CRY_SHEET_ASSETS } from "../../content/rallyingCryAssets";
import {
  SCORCHED_GROUND_EMBER_ASSET,
  SCORCHED_GROUND_TILE_ASSETS,
} from "../../content/scorchedGroundAssets";
import { WALL_SCORPION_SHEET_ASSETS } from "../../content/wallScorpionAssets";
import { WALL_SENTRY_SHEET_ASSETS } from "../../content/wallSentryAssets";
import { WARD_STONES_SHEET_ASSETS } from "../../content/wardStonesAssets";
import { WITCHFIRE_BRAZIERS_SHEET_ASSETS } from "../../content/witchfireBraziersAssets";
import { HOLY_FX_ASSETS } from "../../content/holyFxAssets";
import { SFX_ASSETS } from "../../content/audioAssets";
import { TOWN_INTERIOR_TEXTURE } from "../../content/townInteriorAssets";

// The loader memos (in-flight promises) outlive a test, so a case that leaves
// one set would hand its load to the next case in this file.
beforeEach(resetGameAssetLoaderForTests);
afterEach(resetGameAssetLoaderForTests);

function fakeLoader(listSize = 0, opts: { iterable?: boolean } = {}) {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  // Iterable mode mirrors Phaser's loader.list (a Set of queued File objects).
  const files = new Set<{ key: string }>();
  const track = (key: unknown, _second?: unknown, _third?: unknown): void => {
    if (opts.iterable && typeof key === "string") files.add({ key });
  };
  const matches = (
    entry: (...args: unknown[]) => void,
    fn: (...args: unknown[]) => void,
  ): boolean =>
    entry === fn || (entry as { fn?: (...args: unknown[]) => void }).fn === fn;
  const remove = (event: string, fn: (...args: unknown[]) => void): void => {
    const list = listeners.get(event);
    if (!list) return;
    listeners.set(
      event,
      list.filter((entry) => !matches(entry, fn)),
    );
  };
  const add =
    (once: boolean) =>
    (event: string, fn: (...args: unknown[]) => void): void => {
      let entry = fn;
      if (once) {
        // Like Phaser's emitter: once removes itself before it runs.
        entry = (...args: unknown[]) => {
          remove(event, fn);
          fn(...args);
        };
        (entry as { fn?: unknown }).fn = fn;
      }
      const list = listeners.get(event) ?? [];
      list.push(entry);
      listeners.set(event, list);
    };
  const loader = {
    setBaseURL: vi.fn(),
    image: vi.fn(track),
    audio: vi.fn(track),
    font: vi.fn(track),
    spritesheet: vi.fn(track),
    atlas: vi.fn(track),
    once: vi.fn(add(true)),
    // The batch also listens for every file, so it can filter the art as it lands.
    on: vi.fn(add(false)),
    off: vi.fn(remove),
    reset: vi.fn(),
    inflight: new Set<{ resetXHR: () => void }>(),
    list: opts.iterable ? files : { size: listSize },
    start: vi.fn(),
    emit(event: string, ...args: unknown[]) {
      for (const fn of [...(listeners.get(event) ?? [])]) fn(...args);
    },
  };
  return loader;
}

/**
 * Phaser's scene status values (its `scene/const.js`), which this build does
 * not expose on the Phaser namespace.
 */
const SCENE_STATUS = {
  CREATING: 4,
  RUNNING: 5,
  PAUSED: 6,
  SLEEPING: 7,
  SHUTDOWN: 8,
} as const;

function fakeScene(
  loader: ReturnType<typeof fakeLoader>,
  registry: Record<string, unknown> = {},
) {
  const textures = new Map<string, { setFilter: ReturnType<typeof vi.fn> }>();
  const game = {
    registry: {
      get: (key: string) => registry[key],
      set: (key: string, value: unknown) => {
        registry[key] = value;
      },
    },
    scene: {
      getScene: (key: string) => (registry[`scene:${key}`] ? {} : null),
      add: vi.fn(),
    },
    textures: { exists: () => true },
  };
  const toast = {
    setOrigin: vi.fn(() => toast),
    setScrollFactor: vi.fn(() => toast),
    setDepth: vi.fn(() => toast),
    setText: vi.fn(() => toast),
    destroy: vi.fn(),
  };
  const scene = {
    load: loader,
    game,
    add: { text: vi.fn(() => toast) },
    time: {
      delayedCall: vi.fn((_ms: number, _fn: () => void) => ({
        remove: vi.fn(),
      })),
    },
    sys: { settings: { status: SCENE_STATUS.RUNNING } },
    events: { once: vi.fn() },
    cache: { audio: { exists: () => false } },
    textures: {
      exists: (key: string) => textures.has(key) || key === "player_s",
      get: (key: string) => {
        const existing = textures.get(key);
        if (existing) return existing;
        const created = { setFilter: vi.fn() };
        textures.set(key, created);
        return created;
      },
      createCanvas: (key: string) => {
        textures.set(key, { setFilter: vi.fn() });
        return {
          context: { clearRect: vi.fn() },
          refresh: vi.fn(),
        } as unknown as Phaser.Textures.CanvasTexture;
      },
    },
    anims: {
      exists: () => false,
      create: vi.fn(),
      generateFrameNumbers: vi.fn(() => []),
    },
    texturesMap: textures,
  };
  return scene as unknown as Phaser.Scene & {
    load: ReturnType<typeof fakeLoader>;
    game: typeof game;
    add: { text: ReturnType<typeof vi.fn> };
    texturesMap: typeof textures;
  };
}

/** Shutdown handlers the in-flight batches registered on the scene. */
function shutdownHandlers(scene: Phaser.Scene): Array<() => void> {
  return (
    scene.events.once as unknown as {
      mock: { calls: Array<[string, () => void]> };
    }
  ).mock.calls
    .filter(([event]) => event === Phaser.Scenes.Events.SHUTDOWN)
    .map(([, handler]) => handler);
}

/** Set the build revision for one call, deleting it again when it was absent. */
function withBuildId(value: string, run: () => void): void {
  const env = import.meta.env as unknown as Record<string, unknown>;
  const prev = env.VITE_BUILD_ID;
  env.VITE_BUILD_ID = value;
  try {
    run();
  } finally {
    if (prev === undefined) delete env.VITE_BUILD_ID;
    else env.VITE_BUILD_ID = prev;
  }
}

describe("GameAssetLoader queues", () => {
  it("queues town boot, town fluff, and defense assets onto the loader", () => {
    const loader = fakeLoader();
    queueMinimalTownBootAssets(loader as never, "/");
    expect(loader.setBaseURL).toHaveBeenCalledWith("/");
    expect(loader.image.mock.calls.length).toBeGreaterThan(0);
    expect(loader.atlas.mock.calls.map((c) => c[0])).toEqual([
      "town_iso_lit",
      "town_iso_dim",
      "town_iso_ground",
    ]);
    expect(loader.font.mock.calls.length).toBe(2);

    const fluff = fakeLoader();
    queueTownIconAssets(fluff as never, "/cdn/");
    queueSfxAssets(fluff as never, "/cdn/");
    expect(fluff.setBaseURL).toHaveBeenCalledWith("/cdn/");
    expect(fluff.image.mock.calls.length).toBeGreaterThan(0);
    expect(fluff.audio.mock.calls.length).toBeGreaterThan(0);

    withBuildId("rev123", () => {
      const fluffRev = fakeLoader();
      queueTownIconAssets(fluffRev as never, "/");
      expect(
        fluffRev.image.mock.calls.some((call) =>
          String(call[1]).includes("v=rev123"),
        ),
      ).toBe(true);
    });

    const defense = fakeLoader();
    queueDefenseBootAssets(defense as never, "/");
    expect(defense.image.mock.calls.length).toBeGreaterThan(0);
    expect(defense.font.mock.calls.length).toBeGreaterThan(0);
    const bootImageKeys = defense.image.mock.calls.map((c) => c[0]);
    // A night start needs the flat strike/projectile frames...
    expect(bootImageKeys).toContain("fx_player_melee");
    // ...and the Scorched Ground tiles...
    for (const asset of SCORCHED_GROUND_TILE_ASSETS) {
      expect(bootImageKeys).toContain(asset.key);
    }
    // ...and the field sheets, but none of the deferred effect sheets.
    expect(defense.spritesheet.mock.calls.map((c) => c[0])).toEqual([
      ...PLAYER_SPRITE_SHEET_ASSETS.map((s) => s.key),
      ...CONTRACT_ALLY_SPRITE_SHEET_ASSETS.map((s) => s.key),
      ...ENEMY_SPRITE_SHEET_ASSETS.map((s) => s.key),
      ...WALL_SENTRY_SHEET_ASSETS.map((s) => s.key),
      ...WALL_SCORPION_SHEET_ASSETS.map((s) => s.key),
      ...PITCH_SPOUTS_SHEET_ASSETS.map((s) => s.key),
      ...WARD_STONES_SHEET_ASSETS.map((s) => s.key),
      ...WITCHFIRE_BRAZIERS_SHEET_ASSETS.map((s) => s.key),
      ...RALLYING_CRY_SHEET_ASSETS.map((s) => s.key),
      ...BEACON_FLARE_SHEET_ASSETS.map((s) => s.key),
      SCORCHED_GROUND_EMBER_ASSET.key,
    ]);

    withBuildId("rev456", () => {
      const defenseRev = fakeLoader();
      queueDefenseBootAssets(defenseRev as never, "/");
      expect(
        defenseRev.font.mock.calls.some((call) =>
          String((call[0] as { url?: unknown }).url).includes("v=rev456"),
        ),
      ).toBe(true);
    });

    const fx = fakeLoader();
    queueDefenseFxAssets(
      fx as never,
      "/",
      (key) => key === HOLY_FX_ASSETS[0].key,
    );
    expect(fx.image.mock.calls.map((c) => c[0])).toEqual([
      "fx_burn_status_pvfx_motes_ember",
      "fx_burn_status_pvfx_rising_embers",
    ]);
    const fxSheetKeys = fx.spritesheet.mock.calls.map((c) => c[0]);
    expect(fxSheetKeys).toContain("fx_melee_grunt");
    // Already-loaded sheets are not queued again.
    expect(fxSheetKeys).not.toContain(HOLY_FX_ASSETS[0].key);

    const fxAll = fakeLoader();
    queueDefenseFxAssets(fxAll as never, "/");
    expect(fxAll.spritesheet.mock.calls.length).toBeGreaterThan(
      fxSheetKeys.length,
    );
  });
});

describe("runQueuedLoader", () => {
  it("drops a stalled loader queue so a retry starts fresh", async () => {
    vi.useFakeTimers();
    try {
      const loader = fakeLoader(2);
      const scene = fakeScene(loader);
      const stale = { resetXHR: vi.fn() };
      loader.inflight.add(stale);
      const pending = runQueuedLoader(scene, () => undefined);
      const rejection = expect(pending).rejects.toThrow("Timed out");
      await vi.advanceTimersByTimeAsync(BATCH_TIMEOUT_MS);
      await rejection;
      // Phaser's loader would ignore every later start() while the dead
      // request stayed in its inflight set.
      expect(loader.reset).toHaveBeenCalledOnce();
      // The dead request cannot report into the batch that follows.
      expect(stale.resetXHR).toHaveBeenCalledOnce();
      expect(loader.start).toHaveBeenCalledOnce();

      const retry = runQueuedLoader(scene, () => undefined);
      expect(loader.start).toHaveBeenCalledTimes(2);
      loader.emit(Phaser.Loader.Events.COMPLETE);
      await retry;
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails every batch sharing the stalled loader once and drops their listeners", async () => {
    vi.useFakeTimers();
    try {
      const loader = fakeLoader(2);
      const scene = fakeScene(loader);
      const first = runQueuedLoader(scene, () => undefined);
      const second = runQueuedLoader(scene, () => undefined);
      const firstReject = expect(first).rejects.toThrow("Timed out");
      const secondReject = expect(second).rejects.toThrow("Timed out");
      await vi.advanceTimersByTimeAsync(BATCH_TIMEOUT_MS);
      await Promise.all([firstReject, secondReject]);
      expect(loader.reset).toHaveBeenCalledOnce();
      // No old listener reacts to a later batch's events.
      const retry = runQueuedLoader(scene, () => undefined);
      loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "new" });
      await expect(retry).rejects.toThrow("Failed to load asset: new");
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps the loader running after one file fails", async () => {
    const loader = fakeLoader(1);
    const scene = fakeScene(loader);
    const stale = { resetXHR: vi.fn() };
    loader.inflight.add(stale);
    const pending = runQueuedLoader(scene, () => undefined);
    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "player_s" });
    await expect(pending).rejects.toThrow("Failed to load asset: player_s");
    // The remaining files still land; a retry reuses what is already cached.
    expect(loader.reset).not.toHaveBeenCalled();
    expect(stale.resetXHR).not.toHaveBeenCalled();
  });

  it("leaves a stopped scene's loader alone", async () => {
    const loader = fakeLoader(2);
    const scene = fakeScene(loader);
    const pending = runQueuedLoader(scene, () => undefined);
    shutdownHandlers(scene).at(-1)?.();
    await expect(pending).rejects.toThrow("Scene stopped");
    expect(loader.reset).not.toHaveBeenCalled();
  });

  it("resolves immediately when the queue is empty", async () => {
    const loader = fakeLoader(0);
    const scene = fakeScene(loader);
    await runQueuedLoader(scene, () => undefined);
    expect(loader.start).not.toHaveBeenCalled();
  });

  it("starts the loader and resolves on COMPLETE", async () => {
    const loader = fakeLoader(3);
    const scene = fakeScene(loader);
    const pending = runQueuedLoader(scene, (queued) => {
      queued.image("k", "f.png");
    });
    expect(loader.start).toHaveBeenCalledOnce();
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await pending;
  });

  it("rejects when a file fails to load", async () => {
    const loader = fakeLoader(1);
    const scene = fakeScene(loader);
    const pending = runQueuedLoader(scene, () => undefined);
    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "player_s" });
    await expect(pending).rejects.toThrow("Failed to load asset: player_s");
  });

  it("filters each pixel-art texture as its file lands, once", async () => {
    const loader = fakeLoader(2);
    const scene = fakeScene(loader);
    const pending = runQueuedLoader(scene, () => undefined);

    loader.emit(Phaser.Loader.Events.FILE_COMPLETE, "player_s", "image");
    const filter = scene.texturesMap.get("player_s");
    expect(filter?.setFilter).toHaveBeenCalledWith(
      Phaser.Textures.FilterMode.NEAREST,
    );

    // A second file event for the same key, and the sweep at COMPLETE, skip it.
    loader.emit(Phaser.Loader.Events.FILE_COMPLETE, "player_s", "image");
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await pending;
    expect(filter?.setFilter).toHaveBeenCalledOnce();
  });

  it("ignores a late file after a timed-out batch and lets a retry succeed", async () => {
    vi.useFakeTimers();
    try {
      const loader = fakeLoader(2);
      const scene = fakeScene(loader);
      const first = runQueuedLoader(scene, () => undefined);
      const rejection = expect(first).rejects.toThrow("Timed out");
      await vi.advanceTimersByTimeAsync(BATCH_TIMEOUT_MS);
      await rejection;
      expect(() =>
        loader.emit(Phaser.Loader.Events.FILE_COMPLETE, "player_s", "image"),
      ).not.toThrow();
      const retry = runQueuedLoader(scene, () => undefined);
      loader.emit(Phaser.Loader.Events.COMPLETE);
      await expect(retry).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("lets a later attempt succeed after a flaky request failed", async () => {
    const loader = fakeLoader(2);
    const scene = fakeScene(loader);
    const first = runQueuedLoader(scene, () => undefined);
    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "player_s" });
    await expect(first).rejects.toThrow("Failed to load asset: player_s");
    const second = runQueuedLoader(scene, () => undefined);
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await expect(second).resolves.toBeUndefined();
  });

  it("uses a placeholder when a degradable broken clip fails without own-file tracking", async () => {
    const loader = fakeLoader(1);
    const scene = fakeScene(loader);
    vi.spyOn(scene.textures, "createCanvas").mockImplementation(
      (...args: unknown[]) => {
        const key = String(args[0]);
        scene.texturesMap.set(key, { setFilter: vi.fn() });
        return {
          context: { clearRect: vi.fn() },
          refresh: vi.fn(),
        } as unknown as Phaser.Textures.CanvasTexture;
      },
    );
    const pending = runQueuedLoader(scene, (queued) => {
      queued.spritesheet("wall_sentry_tier1_north_broken", "x.png", {
        frameWidth: 32,
        frameHeight: 32,
      });
    });
    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, {
      key: "wall_sentry_tier1_north_broken",
    });
    await expect(pending).resolves.toBeUndefined();
  });

  it("uses a placeholder when a degradable broken wall clip fails", async () => {
    const loader = fakeLoader(1, { iterable: true });
    const scene = fakeScene(loader);
    loader.spritesheet.mockImplementation((key: unknown) => {
      if (typeof key === "string")
        (loader.list as Set<{ key: string }>).add({ key });
    });
    const pending = runQueuedLoader(scene, (queued) => {
      queued.spritesheet("wall_sentry_tier1_north_broken", "x.png", {
        frameWidth: 32,
        frameHeight: 32,
      });
    });
    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, {
      key: "wall_sentry_tier1_north_broken",
    });
    await expect(pending).resolves.toBeUndefined();
    expect(scene.texturesMap.has("wall_sentry_tier1_north_broken")).toBe(true);
  });

  it("defers batch settle when one degradable failure still has duplicate queue counts", async () => {
    const loader = fakeLoader(0, { iterable: true });
    const scene = fakeScene(loader);
    const pending = runQueuedLoader(scene, (queued) => {
      const sheet = (k: string) =>
        queued.spritesheet(k, "x.png", { frameWidth: 32, frameHeight: 32 });
      sheet("wall_sentry_tier1_north_broken");
      sheet("wall_sentry_tier1_north_broken");
    });
    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, {
      key: "wall_sentry_tier1_north_broken",
    });
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await Promise.resolve();
    expect(settled).toBe(false);
    loader.emit(
      Phaser.Loader.Events.FILE_COMPLETE,
      "wall_sentry_tier1_north_broken",
    );
    await expect(pending).resolves.toBeUndefined();
  });
});

describe("ensure asset loaders", () => {
  it("returns immediately when registry flags are already set", async () => {
    const loader = fakeLoader(0);
    const scene = fakeScene(loader, {
      [TOWN_FLUFF_READY_KEY]: true,
      [DEFENSE_ASSETS_READY_KEY]: true,
    });
    await expect(ensureTownFluffLoaded(scene)).resolves.toBeUndefined();
    await expect(ensureDefenseAssetsLoaded(scene)).resolves.toBeUndefined();
    expect(loader.start).not.toHaveBeenCalled();
  });

  it("loads fluff and defense assets once and reuses the in-flight promise", async () => {
    const loader = fakeLoader(2);
    const scene = fakeScene(loader);
    const fluffA = ensureTownFluffLoaded(scene);
    const fluffB = ensureTownFluffLoaded(scene);
    expect(fluffA).toBe(fluffB);
    // The night gate stops at the icons: the SFX decode is a separate batch.
    expect(loader.audio).not.toHaveBeenCalled();
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await fluffA;
    expect(scene.game.registry.get(TOWN_FLUFF_READY_KEY)).toBe(true);
    expect(loader.audio).not.toHaveBeenCalled();

    const defenseLoader = fakeLoader(2);
    const defenseScene = fakeScene(defenseLoader);
    const defA = ensureDefenseAssetsLoaded(defenseScene);
    const defB = ensureDefenseAssetsLoaded(defenseScene);
    expect(defA).toBe(defB);
    defenseLoader.emit(Phaser.Loader.Events.COMPLETE);
    await defA;
    expect(defenseScene.game.registry.get(DEFENSE_ASSETS_READY_KEY)).toBe(true);
    // The deferred effect sheets are not part of that batch.
    expect(defenseLoader.spritesheet.mock.calls.map((c) => c[0])).not.toContain(
      "fx_melee_grunt",
    );
  });

  it("skips SFX clips that are already decoded", () => {
    const loader = fakeLoader();
    queueSfxAssets(loader as never, "/", (key) => key === SFX_ASSETS[0].key);
    expect(loader.audio).toHaveBeenCalledTimes(SFX_ASSETS.length - 1);
  });

  it("queueing the deferred batches from a stopped scene clears them", async () => {
    const loader = fakeLoader(2);
    const scene = fakeScene(loader);
    const fx = ensureDefenseFxLoaded(scene);
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await new Promise((r) => setTimeout(r, 0));
    // Town shuts its loader down while the effect sheets are in flight.
    shutdownHandlers(scene).at(-1)?.();
    await expect(fx).rejects.toThrow("Scene stopped");
    expect(scene.game.registry.get(DEFENSE_FX_READY_KEY)).toBeUndefined();
    // A late COMPLETE from the cleared loader does not settle it twice.
    loader.emit(Phaser.Loader.Events.COMPLETE);

    // The stopped attempt is dropped, so the next scene can re-queue it.
    const retryLoader = fakeLoader(2);
    const retryScene = fakeScene(retryLoader);
    const retry = ensureDefenseFxLoaded(retryScene);
    await new Promise((r) => setTimeout(r, 0));
    retryLoader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, {
      key: "fx_melee_grunt",
    });
    await expect(retry).rejects.toThrow("fx_melee_grunt");
  });

  it("keeps a failed hand-off silent instead of failing the night", async () => {
    const scene = fakeScene(fakeLoader(0));
    // Both caches are unreachable, so queueing either batch throws.
    (scene.textures as unknown as { exists: () => boolean }).exists = () => {
      throw new Error("textures gone");
    };
    (
      scene.cache.audio as unknown as { exists: (key: string) => boolean }
    ).exists = () => {
      throw new Error("audio gone");
    };
    // Defense calls this fire-and-forget: it must not surface as an unhandled
    // rejection, and the run only loses cosmetic art and a clip.
    await expect(ensureNightExtras(scene)).resolves.toBeUndefined();
  });

  it("night readiness waits for the field art and data, not the deferred batches", async () => {
    const registry: Record<string, unknown> = { "scene:Defense": true };
    const scene = fakeScene(fakeLoader(0), registry);
    const store = {
      defenseDataReady: false,
      ensureDefenseDataLoaded: vi.fn(async () => {
        (store as { defenseDataReady: boolean }).defenseDataReady = true;
      }),
    };
    await ensureNightReady(scene, store as unknown as DataStore);
    expect(store.ensureDefenseDataLoaded).toHaveBeenCalledTimes(1);
    // Both deferred batches stay unqueued: the gate never asked for them.
    expect(registry[DEFENSE_FX_READY_KEY]).toBeUndefined();
    expect(registry[TOWN_SFX_READY_KEY]).toBeUndefined();
  });

  it("loads the deferred batches immediately when nothing is missing", async () => {
    const registry: Record<string, unknown> = {};
    const scene = fakeScene(fakeLoader(0), registry);
    ensureNightExtras(scene);
    await new Promise((r) => setTimeout(r, 0));
    await new Promise((r) => setTimeout(r, 0));
    expect(registry[DEFENSE_FX_READY_KEY]).toBe(true);
    expect(registry[TOWN_SFX_READY_KEY]).toBe(true);
  });

  it("queues the deferred SFX and FX behind the batches they follow", async () => {
    const fluffLoader = fakeLoader(2);
    const fluffScene = fakeScene(fluffLoader);
    const sfx = ensureTownSfxLoaded(fluffScene);
    expect(fluffLoader.audio).not.toHaveBeenCalled();
    fluffLoader.emit(Phaser.Loader.Events.COMPLETE);
    await new Promise((r) => setTimeout(r, 0));
    expect(fluffLoader.audio).toHaveBeenCalled();
    fluffLoader.emit(Phaser.Loader.Events.COMPLETE);
    await sfx;
    expect(fluffScene.game.registry.get(TOWN_SFX_READY_KEY)).toBe(true);

    const loader = fakeLoader(2);
    // The field art is already in, so only the deferred FX sheets queue here.
    const scene = fakeScene(loader, { [DEFENSE_ASSETS_READY_KEY]: true });
    const fx = ensureDefenseFxLoaded(scene);
    expect(loader.spritesheet).not.toHaveBeenCalled();
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await new Promise((r) => setTimeout(r, 0));
    expect(loader.spritesheet).toHaveBeenCalled();
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await fx;
    expect(scene.game.registry.get(DEFENSE_FX_READY_KEY)).toBe(true);
  });

  it("roster readiness is the defense data alone, not the prefetch", async () => {
    const store = {
      defenseDataReady: false,
      ensureDefenseDataLoaded: vi.fn(async () => {
        (store as { defenseDataReady: boolean }).defenseDataReady = true;
      }),
    } as unknown as DataStore;

    expect(isRosterDataReady(store)).toBe(false);
    await ensureRosterDataReady(store);
    expect(store.ensureDefenseDataLoaded).toHaveBeenCalledTimes(1);
    expect(isRosterDataReady(store)).toBe(true);
  });

  it("prefetching town-reachable ready loads remaining work and clears on error", async () => {
    const loader = fakeLoader(0);
    // Scenes count as registered so no lazy scene import is left running
    // after the test (it would outlive the file in shared-worker runs).
    const registry: Record<string, unknown> = {
      "scene:Defense": true,
      "scene:DebugMenu": true,
      "scene:TownEndlessSetup": true,
      "scene:TownWavePlannerSetup": true,
    };
    const scene = fakeScene(loader, registry);
    const store = {
      defenseDataReady: false,
      ensureDefenseDataLoaded: vi.fn(async () => {
        throw new Error("data failed");
      }),
    } as unknown as DataStore;

    const first = ensureTownReachableReady(scene, store);
    const second = ensureTownReachableReady(scene, store);
    expect(first).toBe(second);
    await expect(first).rejects.toThrow("data failed");

    // After a failure the promise is cleared so a later call can retry.
    (
      store.ensureDefenseDataLoaded as ReturnType<typeof vi.fn>
    ).mockResolvedValue(undefined);
    registry[TOWN_FLUFF_READY_KEY] = true;
    registry[DEFENSE_ASSETS_READY_KEY] = true;
    (store as { defenseDataReady: boolean }).defenseDataReady = true;
    // A stale memo would hand back the rejected attempt instead.
    await expect(
      ensureTownReachableReady(scene, store),
    ).resolves.toBeUndefined();
  });

  it("fails a stalled batch instead of waiting forever", async () => {
    resetGameAssetLoaderForTests();
    vi.useFakeTimers();
    try {
      const scene = fakeScene(fakeLoader(2));
      const fluff = ensureTownFluffLoaded(scene);
      const rejection = expect(fluff).rejects.toThrow("Timed out");
      await vi.advanceTimersByTimeAsync(BATCH_TIMEOUT_MS);
      await rejection;
      expect(scene.game.registry.get(TOWN_FLUFF_READY_KEY)).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps a slow batch alive while files keep landing, and fails it once they stop", async () => {
    vi.useFakeTimers();
    try {
      const loader = fakeLoader(3);
      const pending = runQueuedLoader(fakeScene(loader), () => undefined);
      let outcome: "pending" | "resolved" | "rejected" = "pending";
      pending.then(
        () => {
          outcome = "resolved";
        },
        () => {
          outcome = "rejected";
        },
      );
      // Well past BATCH_TIMEOUT_MS in total, but never that long between files.
      for (const key of ["a", "b", "c"]) {
        await vi.advanceTimersByTimeAsync(BATCH_TIMEOUT_MS - 1_000);
        expect(outcome).toBe("pending");
        loader.emit(Phaser.Loader.Events.FILE_COMPLETE, key, "image");
      }
      const rejection = expect(pending).rejects.toThrow("Timed out");
      await vi.advanceTimersByTimeAsync(BATCH_TIMEOUT_MS);
      await rejection;
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails a batch that stopped landing files while the page slept", async () => {
    vi.useFakeTimers();
    // A page whose visibility can be toggled (this file runs in node).
    const visibilityListeners = new Set<() => void>();
    vi.stubGlobal("document", {
      hidden: false,
      addEventListener: (_event: string, fn: () => void) =>
        visibilityListeners.add(fn),
      removeEventListener: (_event: string, fn: () => void) =>
        visibilityListeners.delete(fn),
    });
    const wake = (): void => {
      for (const fn of [...visibilityListeners]) fn();
    };
    try {
      const loader = fakeLoader(2);
      const pending = runQueuedLoader(fakeScene(loader), () => undefined);
      let outcome: "pending" | "rejected" = "pending";
      pending.catch(() => {
        outcome = "rejected";
      });
      loader.emit(Phaser.Loader.Events.FILE_COMPLETE, "a", "image");
      // A quick tab switch with progress behind it is not a stall.
      wake();
      await Promise.resolve();
      expect(outcome).toBe("pending");
      // The tab slept: no file lands, and the player comes back to it.
      await vi.advanceTimersByTimeAsync(WAKE_STALL_GRACE_MS);
      wake();
      await expect(pending).rejects.toThrow("Timed out");
      // The stuck queue is dropped so Retry can start the files again.
      expect(loader.reset).toHaveBeenCalledOnce();
      // The batch dropped its listener with the promise it settled.
      expect(visibilityListeners.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("clears a failed gate batch so Retry queues it again", async () => {
    resetGameAssetLoaderForTests();
    const fluffLoader = fakeLoader(2);
    const fluff = ensureTownFluffLoaded(fakeScene(fluffLoader));
    fluffLoader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "ui_coins" });
    await expect(fluff).rejects.toThrow("ui_coins");
    // The memo is dropped, so Town's Retry panel queues the icons again.
    await expect(
      ensureTownFluffLoaded(fakeScene(fakeLoader(0))),
    ).resolves.toBeUndefined();

    const defenseLoader = fakeLoader(2);
    const defense = ensureDefenseAssetsLoaded(fakeScene(defenseLoader));
    defenseLoader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, {
      key: "enemy_grunt",
    });
    await expect(defense).rejects.toThrow("enemy_grunt");
    await expect(
      ensureDefenseAssetsLoaded(fakeScene(fakeLoader(0))),
    ).resolves.toBeUndefined();
  });

  it("remembers a failed optional sound and skips it until Retry clears it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const failedKey = SFX_ASSETS[0].key;
      const firstLoader = fakeLoader(2);
      const firstScene = fakeScene(firstLoader, {
        [TOWN_FLUFF_READY_KEY]: true,
      });
      const first = ensureTownSfxLoaded(firstScene);
      await new Promise((r) => setTimeout(r, 0));
      firstLoader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, {
        key: failedKey,
      });
      await expect(first).rejects.toThrow(`Failed to load asset: ${failedKey}`);
      expect(warn).toHaveBeenCalledWith(
        "Optional asset load failed",
        expect.objectContaining({
          assetKey: failedKey,
          optional: true,
          reason: "load-error",
        }),
      );
      expect(firstScene.add.text).toHaveBeenCalledWith(
        expect.any(Number),
        expect.any(Number),
        "Some sounds could not load.",
        expect.anything(),
      );

      // A later batch skips the remembered 404 instead of asking again.
      const secondLoader = fakeLoader(2);
      const secondScene = fakeScene(secondLoader, {
        [TOWN_FLUFF_READY_KEY]: true,
      });
      const second = ensureTownSfxLoaded(secondScene);
      await new Promise((r) => setTimeout(r, 0));
      const queuedSecond = secondLoader.audio.mock.calls.map((c) => c[0]);
      expect(queuedSecond).not.toContain(failedKey);
      expect(queuedSecond).toHaveLength(SFX_ASSETS.length - 1);
      secondLoader.emit(Phaser.Loader.Events.COMPLETE);
      await second;

      // An explicit Retry clears the memory and queues the missing file again.
      clearDeferredAssetFailures();
      const retryLoader = fakeLoader(2);
      const retryScene = fakeScene(retryLoader, {
        [TOWN_FLUFF_READY_KEY]: true,
      });
      const retry = ensureTownSfxLoaded(retryScene);
      await new Promise((r) => setTimeout(r, 0));
      expect(retryLoader.audio.mock.calls.map((c) => c[0])).toContain(
        failedKey,
      );
      retryLoader.emit(Phaser.Loader.Events.COMPLETE);
      await retry;
    } finally {
      warn.mockRestore();
    }
  });

  it("shows a non-blocking notice for a failed optional effect", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const loader = fakeLoader(2);
      const scene = fakeScene(loader, { [DEFENSE_ASSETS_READY_KEY]: true });
      const fx = ensureDefenseFxLoaded(scene);
      await new Promise((r) => setTimeout(r, 0));
      loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, {
        key: "fx_melee_grunt",
      });
      await expect(fx).rejects.toThrow("Failed to load asset: fx_melee_grunt");
      expect(scene.add.text).toHaveBeenCalledWith(
        expect.any(Number),
        expect.any(Number),
        "Some effects could not load.",
        expect.anything(),
      );
      expect(warn).toHaveBeenCalledWith(
        "Optional asset load failed",
        expect.objectContaining({
          assetKey: "fx_melee_grunt",
          optional: true,
          reason: "load-error",
        }),
      );
    } finally {
      warn.mockRestore();
    }
  });
});

describe("a night that interrupts the town prefetch", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  /** Town's prefetch with every lazy scene already registered. */
  function midPrefetch() {
    const loader = fakeLoader(2);
    const registry: Record<string, unknown> = {
      "scene:Defense": true,
      "scene:DebugMenu": true,
      "scene:TownEndlessSetup": true,
      "scene:TownWavePlannerSetup": true,
    };
    const scene = fakeScene(loader, registry);
    const store = {
      defenseDataReady: true,
      ensureDefenseDataLoaded: async () => undefined,
    } as unknown as DataStore;
    return { loader, registry, scene, store };
  }

  it("hands the deferred batches to the night instead of failing the prefetch", async () => {
    const { loader, registry, scene, store } = midPrefetch();

    const prefetch = ensureTownReachableReady(scene, store);
    // Icons and field art land, then the two deferred batches go in flight.
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await new Promise((r) => setTimeout(r, 0));
    expect(registry[DEFENSE_FX_READY_KEY]).toBeUndefined();

    // The player starts a night: Town, and the loader it queued them on, stops.
    for (const shutdown of shutdownHandlers(scene)) shutdown();

    // That is a hand-off (Defense re-queues what is missing), not a failure, so
    // the prefetch settles instead of hanging on the cleared loader...
    await expect(prefetch).resolves.toBeUndefined();
    // ...and the deferred art is still missing, so nothing claims a ready Town.
    expect(registry[DEFENSE_FX_READY_KEY]).toBeUndefined();
    expect(registry[TOWN_SFX_READY_KEY]).toBeUndefined();
  });

  it("does not fail the prefetch when a deferred batch fails on its own", async () => {
    const { loader, registry, scene, store } = midPrefetch();

    const prefetch = ensureTownReachableReady(scene, store);
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await new Promise((r) => setTimeout(r, 0));
    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, {
      key: "fx_melee_grunt",
    });

    // A failed sound or effect is left out; it must not fail Town or stack a
    // second error panel over a night start.
    await expect(prefetch).resolves.toBeUndefined();
    expect(registry[DEFENSE_FX_READY_KEY]).toBeUndefined();
    expect(registry[TOWN_SFX_READY_KEY]).toBeUndefined();
  });

  it("reports the E2E assetsLoaded flag with the sheets, not the audio decode", async () => {
    vi.stubEnv("VITE_E2E", "true");
    const win: {
      location: { href: string };
      __DEFENSEGAME_E2E__?: { assetsLoaded?: boolean };
    } = { location: { href: "http://localhost/?e2e=1" } };
    vi.stubGlobal("window", win);
    // The field art is ready and the SFX decode can never land.
    const scene = fakeScene(fakeLoader(0), {
      [DEFENSE_ASSETS_READY_KEY]: true,
    });
    (scene.cache.audio as unknown as { exists: () => boolean }).exists = () => {
      throw new Error("audio gone");
    };

    await ensureNightExtras(scene);

    expect(scene.game.registry.get(DEFENSE_FX_READY_KEY)).toBe(true);
    expect(scene.game.registry.get(TOWN_SFX_READY_KEY)).toBeUndefined();
    // Town's interrupted prefetch never published the flag; this path does.
    expect(win.__DEFENSEGAME_E2E__?.assetsLoaded).toBe(true);
  });

  it("queues the field art on the night when Town's attempt was stopped", async () => {
    // Town owns the field-art batch and its loader stops mid-batch.
    const town = fakeScene(fakeLoader(2));
    const gate = ensureDefenseAssetsLoaded(town);
    // The night needs the effect sheets, which sit on that field art.
    const defenseLoader = fakeLoader(0);
    const defense = fakeScene(defenseLoader);
    const fx = ensureDefenseFxLoaded(defense);
    shutdownHandlers(town).at(-1)?.();

    await expect(gate).rejects.toThrow("Scene stopped");
    await expect(fx).resolves.toBeUndefined();
    expect(defense.game.registry.get(DEFENSE_FX_READY_KEY)).toBe(true);
    expect(defenseLoader.spritesheet).toHaveBeenCalled();
  });

  it("refuses to queue onto a scene that already stopped", async () => {
    const loader = fakeLoader(2);
    const scene = fakeScene(loader);
    scene.sys.settings.status = SCENE_STATUS.SHUTDOWN;

    await expect(ensureTownFluffLoaded(scene)).rejects.toThrow("Scene stopped");
    expect(loader.start).not.toHaveBeenCalled();
  });

  it("still queues onto a scene that is creating, paused or sleeping", async () => {
    for (const status of [
      SCENE_STATUS.CREATING,
      SCENE_STATUS.PAUSED,
      SCENE_STATUS.SLEEPING,
    ]) {
      resetGameAssetLoaderForTests();
      const scene = fakeScene(fakeLoader(0));
      scene.sys.settings.status = status;

      await expect(ensureTownFluffLoaded(scene)).resolves.toBeUndefined();
      expect(scene.game.registry.get(TOWN_FLUFF_READY_KEY)).toBe(true);
    }
  });

  it("settles a batch on its own files without waiting for a sibling batch", async () => {
    const loader = fakeLoader(0, { iterable: true });
    const scene = fakeScene(loader);
    const fieldArt = runQueuedLoader(scene, (l) => {
      l.image("player_s", "player_s.png");
      l.image("player_e", "player_e.png");
    });
    const sfx = runQueuedLoader(scene, (l) => {
      l.audio("sfx_hit", "sfx_hit.mp3");
    });
    let fieldDone = false;
    let sfxDone = false;
    void fieldArt.then(() => {
      fieldDone = true;
    });
    void sfx.then(() => {
      sfxDone = true;
    });

    loader.emit(Phaser.Loader.Events.FILE_COMPLETE, "player_s", "image");
    await Promise.resolve();
    expect(fieldDone).toBe(false);
    loader.emit(Phaser.Loader.Events.FILE_COMPLETE, "player_e", "image");
    await fieldArt;
    expect(fieldDone).toBe(true);
    // The SFX queued beside it is still loading; the field art does not wait.
    expect(sfxDone).toBe(false);

    loader.emit(Phaser.Loader.Events.FILE_COMPLETE, "sfx_hit", "audio");
    await sfx;
    expect(sfxDone).toBe(true);
  });

  it("ignores a failed file that belongs to a sibling batch", async () => {
    const loader = fakeLoader(0, { iterable: true });
    const scene = fakeScene(loader);
    const fieldArt = runQueuedLoader(scene, (l) => {
      l.image("player_s", "player_s.png");
    });
    const sfx = runQueuedLoader(scene, (l) => {
      l.audio("sfx_hit", "sfx_hit.mp3");
    });
    let fieldDone = false;
    let fieldFailed = false;
    void fieldArt.then(
      () => {
        fieldDone = true;
      },
      () => {
        fieldFailed = true;
      },
    );

    const sfxReject = expect(sfx).rejects.toThrow(
      "Failed to load asset: sfx_hit",
    );
    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "sfx_hit" });
    await sfxReject;
    await Promise.resolve();
    // The failed sound does not fail the field art that shares the loader.
    expect(fieldFailed).toBe(false);
    expect(fieldDone).toBe(false);

    loader.emit(Phaser.Loader.Events.FILE_COMPLETE, "player_s", "image");
    await fieldArt;
    expect(fieldDone).toBe(true);
  });

  it("still fails its own file after a sibling batch failed", async () => {
    const loader = fakeLoader(0, { iterable: true });
    const scene = fakeScene(loader);
    const fieldArt = runQueuedLoader(scene, (l) => {
      l.image("player_s", "player_s.png");
    });
    void runQueuedLoader(scene, (l) => {
      l.audio("sfx_hit", "sfx_hit.mp3");
    }).catch(() => undefined);

    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "sfx_hit" });
    await Promise.resolve();
    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "player_s" });
    await expect(fieldArt).rejects.toThrow("Failed to load asset: player_s");
  });

  it("resolves an empty batch at once even while a sibling batch is loading", async () => {
    const loader = fakeLoader(0, { iterable: true });
    const scene = fakeScene(loader);
    const first = runQueuedLoader(scene, (l) => {
      l.image("player_s", "player_s.png");
    });
    expect(loader.start).toHaveBeenCalledTimes(1);

    await expect(
      runQueuedLoader(scene, () => undefined),
    ).resolves.toBeUndefined();
    expect(loader.start).toHaveBeenCalledTimes(1);

    loader.emit(Phaser.Loader.Events.FILE_COMPLETE, "player_s", "image");
    await first;
  });

  it("ignores queued entries that have no string key and counts repeated keys", async () => {
    const loader = fakeLoader(0, { iterable: true });
    const scene = fakeScene(loader);
    let done = false;
    const batch = runQueuedLoader(scene, (l) => {
      (l.list as unknown as Set<unknown>).add({ noKey: true });
      l.image("player_s", "a.png");
      l.image("player_s", "b.png");
    }).then(() => {
      done = true;
    });

    // The first file with this key leaves the second still to land.
    loader.emit(Phaser.Loader.Events.FILE_COMPLETE, "player_s", "image");
    await Promise.resolve();
    expect(done).toBe(false);
    loader.emit(Phaser.Loader.Events.FILE_COMPLETE, "player_s", "image");
    await batch;
    expect(done).toBe(true);
  });

  it("keeps a newer scene's in-flight FX batch when an older one fails", async () => {
    const loaderA = fakeLoader(2);
    const loaderB = fakeLoader(2);
    const sceneA = fakeScene(loaderA, { [DEFENSE_ASSETS_READY_KEY]: true });
    const sceneB = fakeScene(loaderB, { [DEFENSE_ASSETS_READY_KEY]: true });
    const a = ensureDefenseFxLoaded(sceneA);
    const b = ensureDefenseFxLoaded(sceneB);
    // Let both batches finish queueing onto their own loaders.
    await new Promise((r) => setTimeout(r, 0));
    const aReject = expect(a).rejects.toThrow("Failed to load asset: a");
    const bReject = expect(b).rejects.toThrow("Failed to load asset: b");

    loaderA.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "a" });
    await aReject;
    // A's failure must not clear B's memo: B's own load is still in flight.
    expect(ensureDefenseFxLoaded(sceneB)).toBe(b);

    loaderB.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "b" });
    await bReject;
  });

  it("keeps a newer scene's in-flight SFX batch when an older one fails", async () => {
    const loaderA = fakeLoader(2);
    const loaderB = fakeLoader(2);
    const sceneA = fakeScene(loaderA, { [TOWN_FLUFF_READY_KEY]: true });
    const sceneB = fakeScene(loaderB, { [TOWN_FLUFF_READY_KEY]: true });
    const a = ensureTownSfxLoaded(sceneA);
    const b = ensureTownSfxLoaded(sceneB);
    await new Promise((r) => setTimeout(r, 0));
    const aReject = expect(a).rejects.toThrow("Failed to load asset: a");
    const bReject = expect(b).rejects.toThrow("Failed to load asset: b");

    loaderA.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "a" });
    await aReject;
    // A's failure must not clear B's memo: B's own load is still in flight.
    expect(ensureTownSfxLoaded(sceneB)).toBe(b);

    loaderB.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "b" });
    await bReject;
  });

  it("gates Fortify on icons, field art and data only, not the SFX/FX tail", async () => {
    const loader = fakeLoader(0);
    const scene = fakeScene(loader);
    const store = {
      defenseDataReady: false,
      ensureDefenseDataLoaded: vi.fn(async () => {
        store.defenseDataReady = true;
      }),
    };

    await expect(
      ensureFortifyReady(scene, store as unknown as DataStore),
    ).resolves.toBeUndefined();

    expect(scene.game.registry.get(TOWN_FLUFF_READY_KEY)).toBe(true);
    expect(scene.game.registry.get(DEFENSE_ASSETS_READY_KEY)).toBe(true);
    expect(scene.game.registry.get(TOWN_SFX_READY_KEY)).toBeUndefined();
    expect(scene.game.registry.get(DEFENSE_FX_READY_KEY)).toBeUndefined();
    expect(loader.audio).not.toHaveBeenCalled();
  });

  it("starts the night without a failed sound or effect file", async () => {
    const loader = fakeLoader(2);
    const scene = fakeScene(loader, {
      [TOWN_FLUFF_READY_KEY]: true,
      [DEFENSE_ASSETS_READY_KEY]: true,
      "scene:Defense": true,
    });
    const store = {
      defenseDataReady: true,
      ensureDefenseDataLoaded: async () => undefined,
    } as unknown as DataStore;
    const gate = ensureNightLaunchReady(scene, store);
    // Let the deferred FX and SFX batches queue onto the loader.
    await new Promise((r) => setTimeout(r, 0));
    expect(loader.audio).toHaveBeenCalled();

    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "sfx_hit" });

    // The gate still finishes, so the loading overlay closes and the night runs
    // without the failed asset.
    await expect(gate).resolves.toBeUndefined();
    expect(scene.game.registry.get(TOWN_SFX_READY_KEY)).toBeUndefined();
    expect(scene.game.registry.get(DEFENSE_FX_READY_KEY)).toBeUndefined();
  });

  it("keeps the night start alive when a sound fails beside pending field art", async () => {
    const loader = fakeLoader(0, { iterable: true });
    const scene = fakeScene(loader, {
      [TOWN_FLUFF_READY_KEY]: true,
      "scene:Defense": true,
    });
    const store = {
      defenseDataReady: true,
      ensureDefenseDataLoaded: async () => undefined,
    } as unknown as DataStore;
    const gate = ensureNightLaunchReady(scene, store);
    await new Promise((r) => setTimeout(r, 0));

    // The sound batch fails while the field art is still in flight.
    const failed = SFX_ASSETS[0].key;
    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: failed });
    let settled = false;
    void gate.then(
      () => {
        settled = true;
      },
      () => {
        settled = true;
      },
    );
    await Promise.resolve();
    expect(settled).toBe(false);

    // The field art lands; the effect batch queued behind it completes. The
    // failed clip never lands again, like Phaser after a load error.
    const keysOf = (): string[] =>
      [...(loader.list as unknown as Iterable<{ key: string }>)]
        .map((file) => file.key)
        .filter((key) => key !== failed);
    for (const key of keysOf()) {
      loader.emit(Phaser.Loader.Events.FILE_COMPLETE, key, "image");
    }
    await new Promise((r) => setTimeout(r, 0));
    for (const key of keysOf()) {
      loader.emit(Phaser.Loader.Events.FILE_COMPLETE, key, "image");
    }

    await expect(gate).resolves.toBeUndefined();
    expect(scene.game.registry.get(TOWN_SFX_READY_KEY)).toBeUndefined();
    expect(scene.game.registry.get(DEFENSE_FX_READY_KEY)).toBe(true);
  });

  it("still fails the night start when the night field art fails", async () => {
    const loader = fakeLoader(2);
    const scene = fakeScene(loader, { "scene:Defense": true });
    const store = {
      defenseDataReady: true,
      ensureDefenseDataLoaded: async () => undefined,
    } as unknown as DataStore;
    const gate = ensureNightLaunchReady(scene, store);
    await new Promise((r) => setTimeout(r, 0));

    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "ui_coins" });

    await expect(gate).rejects.toThrow("Failed to load asset: ui_coins");
  });
});

describe("optional asset automatic retries", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  async function flush(): Promise<void> {
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
  }

  function stubRetryEvents() {
    const online = new Set<() => void>();
    const visibility = new Set<() => void>();
    const doc = {
      hidden: false,
      addEventListener: (event: string, fn: () => void) => {
        if (event === "visibilitychange") visibility.add(fn);
      },
      removeEventListener: (_event: string, fn: () => void) => {
        visibility.delete(fn);
      },
    };
    const win = {
      addEventListener: (event: string, fn: () => void) => {
        if (event === "online") online.add(fn);
      },
      removeEventListener: (_event: string, fn: () => void) => {
        online.delete(fn);
      },
    };
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", win);
    return {
      fireOnline: () => {
        for (const fn of [...online]) fn();
      },
      fireVisibility: (hidden: boolean) => {
        doc.hidden = hidden;
        for (const fn of [...visibility]) fn();
      },
      counts: () => ({ online: online.size, visibility: visibility.size }),
    };
  }

  function sfxOnlyScene(loader: ReturnType<typeof fakeLoader>) {
    return fakeScene(loader, {
      [TOWN_FLUFF_READY_KEY]: true,
      [DEFENSE_ASSETS_READY_KEY]: true,
      [DEFENSE_FX_READY_KEY]: true,
    });
  }

  async function failFirstSfx(
    scene: ReturnType<typeof fakeScene>,
    loader: ReturnType<typeof fakeLoader>,
  ): Promise<void> {
    const load = ensureTownSfxLoaded(scene);
    await flush();
    loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, {
      key: SFX_ASSETS[0].key,
    });
    await expect(load).rejects.toThrow(SFX_ASSETS[0].key);
  }

  it("queues the failed optional files again when the browser comes back online", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const events = stubRetryEvents();
      const loader = fakeLoader(2);
      const scene = sfxOnlyScene(loader);
      await failFirstSfx(scene, loader);
      expect(failedDeferredAssetKeys()).toEqual([SFX_ASSETS[0].key]);
      expect(events.counts()).toEqual({ online: 1, visibility: 1 });
      expect(loader.audio.mock.calls.length).toBe(SFX_ASSETS.length);

      events.fireOnline();
      // The failed set is cleared before the retry settles: a second call
      // while the retry is queued must not queue another batch.
      retryFailedOptionalAssets();
      await flush();
      const queued = loader.audio.mock.calls.map((call) => call[0]);
      expect(queued.filter((key) => key === SFX_ASSETS[0].key)).toHaveLength(2);
      loader.emit(Phaser.Loader.Events.COMPLETE);
      await flush();
      expect(scene.game.registry.get(TOWN_SFX_READY_KEY)).toBe(true);

      // Nothing is failed any more: a later online event queues nothing.
      const afterSuccess = loader.audio.mock.calls.length;
      events.fireOnline();
      await flush();
      expect(loader.audio.mock.calls.length).toBe(afterSuccess);
    } finally {
      warn.mockRestore();
    }
  });

  it("waits for an active scene before retrying", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const events = stubRetryEvents();
      const loader = fakeLoader(2);
      const scene = sfxOnlyScene(loader);
      await failFirstSfx(scene, loader);
      const calls = loader.audio.mock.calls.length;
      const setStatus = (status: number): void => {
        (scene.sys.settings as unknown as { status: number }).status = status;
      };

      // A hidden tab and a paused scene do not queue work that cannot run.
      events.fireVisibility(true);
      await flush();
      expect(loader.audio.mock.calls.length).toBe(calls);
      setStatus(SCENE_STATUS.PAUSED);
      events.fireOnline();
      await flush();
      expect(loader.audio.mock.calls.length).toBe(calls);

      // A shut-down scene has lost its loader: keep the keys for a later scene.
      setStatus(SCENE_STATUS.SHUTDOWN);
      events.fireVisibility(false);
      await flush();
      expect(loader.audio.mock.calls.length).toBe(calls);
      expect(failedDeferredAssetKeys()).toEqual([SFX_ASSETS[0].key]);

      // Creating is still active: the retry queues the missing clip again.
      setStatus(SCENE_STATUS.CREATING);
      events.fireVisibility(false);
      await flush();
      expect(loader.audio.mock.calls.length).toBeGreaterThan(calls);
      loader.emit(Phaser.Loader.Events.COMPLETE);
      await flush();
    } finally {
      warn.mockRestore();
    }
  });

  it("retries after the delay, up to three delayed attempts", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      stubRetryEvents();
      const loader = fakeLoader(2);
      const scene = sfxOnlyScene(loader);
      const first = ensureTownSfxLoaded(scene);
      await flush();
      loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, {
        key: SFX_ASSETS[0].key,
      });
      await expect(first).rejects.toThrow(SFX_ASSETS[0].key);
      const initialCalls = loader.audio.mock.calls.length;

      for (let attempt = 1; attempt <= 3; attempt += 1) {
        await vi.advanceTimersByTimeAsync(OPTIONAL_ASSET_RETRY_MS);
        await flush();
        expect(loader.audio.mock.calls.length).toBe(
          initialCalls + attempt * SFX_ASSETS.length,
        );
        loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, {
          key: SFX_ASSETS[0].key,
        });
        await flush();
      }

      // No fourth delayed timer is armed; only online or visibility retries now.
      await vi.advanceTimersByTimeAsync(OPTIONAL_ASSET_RETRY_MS * 2);
      await flush();
      expect(loader.audio.mock.calls.length).toBe(
        initialCalls + 3 * SFX_ASSETS.length,
      );
    } finally {
      warn.mockRestore();
    }
  });

  it("shares one toast and one retry timer when both optional batches fail", async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const events = stubRetryEvents();
      const loader = fakeLoader(2);
      const scene = fakeScene(loader, {
        [TOWN_FLUFF_READY_KEY]: true,
        [DEFENSE_ASSETS_READY_KEY]: true,
      });
      const sfx = ensureTownSfxLoaded(scene);
      const fx = ensureDefenseFxLoaded(scene);
      await flush();
      loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "both" });
      await expect(sfx).rejects.toThrow("both");
      await expect(fx).rejects.toThrow("both");
      expect(scene.add.text).toHaveBeenCalledTimes(1);
      const toast = (scene.add.text as ReturnType<typeof vi.fn>).mock
        .results[0]!.value as { setText: ReturnType<typeof vi.fn> };
      expect(toast.setText).toHaveBeenCalledWith(
        "Some sounds and effects could not load.",
      );
      expect(vi.getTimerCount()).toBe(1);

      // A retry where both batches fail again stays handled and re-arms one timer.
      events.fireOnline();
      await flush();
      expect(loader.audio.mock.calls.length).toBe(SFX_ASSETS.length * 2);
      loader.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "both" });
      await flush();
      expect(vi.getTimerCount()).toBe(1);
    } finally {
      warn.mockRestore();
    }
  });

  it("removes retry listeners and timers on reset", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const events = stubRetryEvents();
      const loader = fakeLoader(2);
      const scene = sfxOnlyScene(loader);
      await failFirstSfx(scene, loader);
      expect(events.counts()).toEqual({ online: 1, visibility: 1 });
      resetGameAssetLoaderForTests();
      expect(events.counts()).toEqual({ online: 0, visibility: 0 });
      expect(failedDeferredAssetKeys()).toEqual([]);
      // A second reset with no listeners left is a no-op.
      resetGameAssetLoaderForTests();
    } finally {
      warn.mockRestore();
    }
  });
});

describe("town interior art", () => {
  it("is ready when the texture is already registered", () => {
    const loader = fakeLoader();
    const scene = fakeScene(loader);
    scene.texturesMap.set(TOWN_INTERIOR_TEXTURE.blacksmith, {
      setFilter: vi.fn(),
    });
    expect(isTownInteriorArtReady(scene, "blacksmith")).toBe(true);
    expect(isTownInteriorArtReady(scene, "trader")).toBe(false);
  });

  it("resolves immediately when the texture is already present", async () => {
    const loader = fakeLoader();
    const scene = fakeScene(loader);
    scene.texturesMap.set(TOWN_INTERIOR_TEXTURE.trader, {
      setFilter: vi.fn(),
    });
    await expect(
      ensureTownInteriorArt(scene, "trader"),
    ).resolves.toBeUndefined();
    expect(loader.image).not.toHaveBeenCalled();
  });

  it("queues a load and dedupes concurrent requests", async () => {
    const loader = fakeLoader(1, { iterable: true });
    const scene = fakeScene(loader);
    const first = ensureTownInteriorArt(scene, "trader");
    const second = ensureTownInteriorArt(scene, "trader");
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await Promise.all([first, second]);
    expect(
      loader.image.mock.calls.some(
        (c) => c[0] === TOWN_INTERIOR_TEXTURE.trader,
      ),
    ).toBe(true);
  });

  it("skips loader.image when the texture appears while the batch is queued", async () => {
    const loader = fakeLoader(0, { iterable: true });
    const scene = fakeScene(loader);
    const key = TOWN_INTERIOR_TEXTURE.trader;
    let existsChecks = 0;
    vi.spyOn(scene.textures, "exists").mockImplementation((k: string) => {
      if (k === key) {
        existsChecks += 1;
        return existsChecks >= 2;
      }
      return scene.texturesMap.has(k);
    });
    const pending = ensureTownInteriorArt(scene, "trader");
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await pending;
    expect(loader.image).not.toHaveBeenCalled();
  });

  it("rejects an unknown shop id", async () => {
    const scene = fakeScene(fakeLoader());
    await expect(
      ensureTownInteriorArt(scene, "missing" as "blacksmith"),
    ).rejects.toThrow("no interior art");
  });
});
