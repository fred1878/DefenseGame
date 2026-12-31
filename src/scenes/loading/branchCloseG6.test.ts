import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Phaser from "phaser";
import { SPELL_FX_ASSETS } from "../../content/assets";
import { BURN_STATUS_FX_ASSETS } from "../../content/burnStatusFxAssets";
import { TOWN_PANEL_IMAGE_ASSETS } from "../../content/townIsoAssets";
import {
  ensureTownPanelArt,
  ensureTownSfxLoaded,
  queueDefenseBootAssets,
  queueDefenseFxAssets,
  queueMinimalTownBootAssets,
  resetGameAssetLoaderForTests,
  runQueuedLoader,
  SCENE_STATUS_RUNNING,
  WAKE_STALL_GRACE_MS,
} from "./GameAssetLoader";
import {
  ensureDebugMenuScene,
  ensureDefenseScene,
  ensureEndlessModeSetupScene,
  ensureWavePlannerSetupScene,
  resetLazyScenesForTests,
} from "./lazyScenes";

vi.mock("../DefenseScene", () => ({
  DefenseScene: class DefenseScene {},
}));
vi.mock("../DebugMenuScene", () => ({
  DebugMenuScene: class DebugMenuScene {},
}));
vi.mock("../EndlessModeSetupScene", () => ({
  EndlessModeSetupScene: class EndlessModeSetupScene {},
}));
vi.mock("../WavePlannerSetupScene", () => ({
  WavePlannerSetupScene: class WavePlannerSetupScene {},
}));
vi.mock("../FortifyScene", () => ({
  FortifyScene: class FortifyScene {},
}));

beforeEach(() => {
  resetGameAssetLoaderForTests();
  resetLazyScenesForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function fakeLoader(listSize = 0) {
  const listeners = new Map<string, Array<(...args: unknown[]) => void>>();
  const loader = {
    setBaseURL: vi.fn(),
    image: vi.fn(),
    audio: vi.fn(),
    font: vi.fn(),
    spritesheet: vi.fn(),
    atlas: vi.fn(),
    once: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
      const list = listeners.get(event) ?? [];
      list.push(fn);
      listeners.set(event, list);
    }),
    on: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
      const list = listeners.get(event) ?? [];
      list.push(fn);
      listeners.set(event, list);
    }),
    off: vi.fn((event: string, fn: (...args: unknown[]) => void) => {
      const list = listeners.get(event);
      if (!list) return;
      listeners.set(
        event,
        list.filter((entry) => entry !== fn),
      );
    }),
    reset: vi.fn(),
    inflight: new Set<{ resetXHR: () => void }>(),
    list: { size: listSize },
    start: vi.fn(),
    emit(event: string, ...args: unknown[]) {
      for (const fn of listeners.get(event) ?? []) fn(...args);
    },
  };
  return loader;
}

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
    destroy: vi.fn(),
  };
  const scene = {
    load: loader,
    game,
    add: { text: vi.fn(() => toast) },
    time: {
      delayedCall: vi.fn((_ms: number, fn: () => void) => {
        fn();
        return {};
      }),
    },
    sys: { settings: { status: SCENE_STATUS_RUNNING } },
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
    texturesMap: typeof textures;
  };
}

describe("GameAssetLoader branch closure", () => {
  it("adds the build revision to the minimal town font URLs", () => {
    const env = import.meta.env as unknown as Record<string, unknown>;
    const previous = env.VITE_BUILD_ID;
    env.VITE_BUILD_ID = "rev-g6";
    try {
      const loader = fakeLoader();
      queueMinimalTownBootAssets(loader as never, "/");
      expect(
        loader.font.mock.calls.some((call) =>
          String((call[0] as { url?: unknown }).url).includes("v=rev-g6"),
        ),
      ).toBe(true);
    } finally {
      // Assigning undefined would leave the key as "undefined" in process.env.
      if (previous === undefined) delete env.VITE_BUILD_ID;
      else env.VITE_BUILD_ID = previous;
    }
  });

  it("uses the default spell FX root when an entry has none", () => {
    const assets = SPELL_FX_ASSETS as unknown as Array<{
      key: string;
      file: string;
      root?: string;
    }>;
    const entry = { key: "fx_g6_no_root", file: "g6.png" };
    assets.push(entry);
    try {
      const loader = fakeLoader();
      queueDefenseBootAssets(loader as never, "/");
      const call = loader.image.mock.calls.find(
        (args) => args[0] === entry.key,
      );
      expect(call?.[1]).toBe("assets/spells/fx/g6.png");
    } finally {
      assets.pop();
    }
  });

  it("skips burn-status art that another loader already finished", () => {
    const loader = fakeLoader();
    const loadedKey = BURN_STATUS_FX_ASSETS[0]!.key;
    queueDefenseFxAssets(loader as never, "/", (key) => key === loadedKey);
    expect(loader.image.mock.calls.map((call) => call[0])).not.toContain(
      loadedKey,
    );
    expect(loader.spritesheet.mock.calls.map((call) => call[0])).not.toContain(
      loadedKey,
    );
  });

  it("does not queue panel art that appeared before the batch ran", async () => {
    const loader = fakeLoader(0);
    const scene = fakeScene(loader);
    scene.textures.exists = vi
      .fn()
      .mockReturnValueOnce(false)
      .mockReturnValue(true);

    await expect(ensureTownPanelArt(scene)).resolves.toBeUndefined();

    expect(loader.image).not.toHaveBeenCalled();
  });

  it("adds the build revision to the town panel art URL", async () => {
    vi.stubEnv("VITE_BUILD_ID", "rev-panel");
    const loader = fakeLoader(0);
    const scene = fakeScene(loader);
    const asset = TOWN_PANEL_IMAGE_ASSETS[0]!;

    const pending = ensureTownPanelArt(scene);
    loader.emit(Phaser.Loader.Events.COMPLETE);
    await expect(pending).resolves.toBeUndefined();

    expect(loader.image).toHaveBeenCalledWith(
      asset.key,
      `${asset.path}?v=rev-panel`,
    );
  });

  it("ignores a visibility wake while the page is hidden", async () => {
    vi.useFakeTimers();
    const listeners = new Set<() => void>();
    const doc = {
      hidden: true,
      addEventListener: (_event: string, listener: () => void) =>
        listeners.add(listener),
      removeEventListener: (_event: string, listener: () => void) =>
        listeners.delete(listener),
    };
    vi.stubGlobal("document", doc);
    try {
      const pending = runQueuedLoader(
        fakeScene(fakeLoader(2)),
        () => undefined,
      );
      let outcome: "pending" | "rejected" = "pending";
      pending.catch(() => {
        outcome = "rejected";
      });
      const wake = [...listeners][0]!;

      wake();
      await Promise.resolve();
      expect(outcome).toBe("pending");

      doc.hidden = false;
      await vi.advanceTimersByTimeAsync(WAKE_STALL_GRACE_MS);
      wake();
      await expect(pending).rejects.toThrow("Timed out");

      // The settled batch ignores a late wake even after its listener is gone.
      wake();
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("does not clear another scene's in-flight SFX batch", async () => {
    const loaderA = fakeLoader(2);
    const sceneA = fakeScene(loaderA);
    const loaderB = fakeLoader(2);
    const sceneB = fakeScene(loaderB);

    const a = ensureTownSfxLoaded(sceneA);
    const b = ensureTownSfxLoaded(sceneB);
    const aReject = expect(a).rejects.toThrow("Failed to load asset: a.mp3");
    const bReject = expect(b).rejects.toThrow("Failed to load asset: b.mp3");

    loaderA.emit(Phaser.Loader.Events.COMPLETE);
    await new Promise((resolve) => setTimeout(resolve, 0));
    loaderA.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "a.mp3" });
    await aReject;
    loaderB.emit(Phaser.Loader.Events.FILE_LOAD_ERROR, { key: "b.mp3" });
    await bReject;
  });
});

describe("lazy scene branch closure", () => {
  it("skips a scene that appeared while its chunk was loading", async () => {
    const cases = [
      [ensureDefenseScene, "Defense"],
      [ensureDebugMenuScene, "DebugMenu"],
      [ensureEndlessModeSetupScene, "TownEndlessSetup"],
      [ensureWavePlannerSetupScene, "TownWavePlannerSetup"],
    ] as const;

    for (const [ensure, key] of cases) {
      resetLazyScenesForTests();
      const add = vi.fn();
      const getScene = vi
        .fn()
        .mockReturnValueOnce(null)
        .mockReturnValue({ key });
      const game = {
        scene: { getScene, add },
      } as unknown as Phaser.Game;

      await ensure(game);

      expect(getScene).toHaveBeenCalledWith(key);
      expect(add).not.toHaveBeenCalled();
    }
  });
});
