import { beforeEach, describe, expect, it, vi } from "vitest";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import { REGISTRY_DATA_STORE_KEY } from "../core/registryKeys";
import { FakeEmitter } from "../test/fakeInput";
import { asScene, fakeScene } from "../test/fakeScene";
import { TOWN_INTERIOR_TEXTURE } from "../content/townInteriorAssets";

const hooks = vi.hoisted(() => ({
  artReady: false,
  ensureArt: vi.fn(async () => undefined),
  stockMode: "same" as "same" | "changed",
  fatal: [] as Array<{
    title?: string;
    onRetry?: () => void;
    onClose?: () => void;
  }>,
  panel: null as null | {
    getSave: () => SaveGame;
    onGear: (s: SaveGame) => void;
    dismiss: () => void;
    instance: {
      isOpen: boolean;
      close: () => void;
      destroy: () => void;
      reopen: () => void;
    };
  },
}));

vi.mock("phaser", () => {
  class GameObject {}
  class Image extends GameObject {}
  return {
    default: {
      Scene: class {},
      GameObjects: { GameObject, Image },
    },
  };
});

vi.mock("../input/inputTuning", () => ({
  configureSceneInput: () => undefined,
}));

vi.mock("./loading/GameAssetLoader", () => ({
  isTownInteriorArtReady: () => hooks.artReady,
  ensureTownInteriorArt: () => hooks.ensureArt(),
}));

vi.mock("../ui/panels/FatalErrorPanel", () => ({
  reportFatal: (
    _scene: unknown,
    opts: { title?: string; onRetry?: () => void; onClose?: () => void },
  ) => {
    hooks.fatal.push(opts);
  },
}));

vi.mock("./town/townSetupSceneLifecycle", async (importOriginal) => {
  const mod =
    await importOriginal<typeof import("./town/townSetupSceneLifecycle")>();
  return {
    ...mod,
    closeTownSetupScene: vi.fn(),
    sleepTownSetupScene: vi.fn(),
    pumpPausedTownPrefetch: vi.fn(),
  };
});

vi.mock("../gear/shops", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../gear/shops")>();
  return {
    ...mod,
    ensureShopStock: (before: SaveGame, ..._rest: unknown[]) => {
      if (hooks.stockMode === "changed") {
        return {
          ...before,
          shops: {
            ...before.shops,
            blacksmith: [{ templateId: "ring", rank: 1 }],
          },
        };
      }
      return before;
    },
  };
});

vi.mock("../ui/panels/ShopPanel", () => ({
  ShopPanel: vi.fn(function ShopPanel(
    this: {
      isOpen: boolean;
      close: () => void;
      destroy: () => void;
      reopen: () => void;
      e2eTapTargets: () => Record<string, { x: number; y: number }>;
    },
    _scene: unknown,
    getSave: () => SaveGame,
    onGear: (s: SaveGame) => void,
    dismiss: () => void,
  ) {
    this.isOpen = true;
    this.close = () => {
      this.isOpen = false;
    };
    this.destroy = () => undefined;
    this.reopen = () => {
      this.isOpen = true;
    };
    this.e2eTapTargets = () => ({ "shop-close": { x: 1, y: 2 } });
    hooks.panel = { getSave, onGear, dismiss, instance: this };
  }),
}));

import { TownShopInteriorScene } from "./TownShopInteriorScene";
import {
  closeTownSetupScene,
  pumpPausedTownPrefetch,
  sleepTownSetupScene,
} from "./town/townSetupSceneLifecycle";
import { ShopPanel } from "../ui/panels/ShopPanel";

function bareSave(): SaveGame {
  const save = createNewSave();
  save.gold = 5000;
  return save;
}

function mountScene(opts?: { active?: boolean; isActive?: () => boolean }) {
  const fake = fakeScene({
    textures: [TOWN_INTERIOR_TEXTURE.blacksmith, TOWN_INTERIOR_TEXTURE.trader],
  });
  const save = bareSave();
  const launch = {
    shop: "blacksmith" as const,
    getSave: () => save,
    onGearChanged: vi.fn(),
    onShopStockChanged: vi.fn(),
  };
  const events = new FakeEmitter();
  const scene = new TownShopInteriorScene();
  const store = { buildings: {} };
  Object.assign(scene, {
    launch,
    registry: {
      get: (key: string) =>
        key === REGISTRY_DATA_STORE_KEY ? store : undefined,
      set: vi.fn(),
    },
    add: fake.add,
    children: fake,
    events,
    scene: {
      key: "TownShopInterior",
      isActive: opts?.isActive ?? (() => opts?.active ?? true),
      get: (key: string) =>
        key === "Town"
          ? ({
              scene: { isPaused: () => true },
              load: { isLoading: () => false, update: vi.fn() },
            } as unknown)
          : null,
      sleep: vi.fn(),
      stop: vi.fn(),
    },
    game: asScene(fake).game,
  });
  scene.init(launch);
  return { scene, launch, save, events, fake };
}

describe("TownShopInteriorScene", () => {
  beforeEach(() => {
    hooks.artReady = false;
    hooks.stockMode = "same";
    hooks.panel = null;
    hooks.fatal.length = 0;
    hooks.ensureArt.mockReset();
    hooks.ensureArt.mockResolvedValue(undefined);
    vi.mocked(ShopPanel).mockClear();
    vi.mocked(closeTownSetupScene).mockClear();
    vi.mocked(sleepTownSetupScene).mockClear();
    vi.mocked(pumpPausedTownPrefetch).mockClear();
  });

  it("reports load failures and wires Retry and Close", async () => {
    hooks.artReady = false;
    hooks.ensureArt.mockRejectedValueOnce(new Error("offline"));
    hooks.fatal.length = 0;
    const { scene, launch } = mountScene();
    scene.create();
    await vi.waitFor(() => expect(hooks.fatal).toHaveLength(1));
    expect(hooks.fatal[0]?.title).toBe("Could not load shop interior");
    hooks.fatal[0]?.onClose?.();
    expect(closeTownSetupScene).toHaveBeenCalledWith(scene);
    hooks.artReady = true;
    hooks.ensureArt.mockResolvedValueOnce(undefined);
    hooks.fatal[0]?.onRetry?.();
    await vi.waitFor(() => expect(hooks.panel).not.toBeNull());
    expect(launch.onShopStockChanged).not.toHaveBeenCalled();
  });

  it("stocks the shop on first open and forwards gear saves", async () => {
    hooks.artReady = true;
    hooks.stockMode = "changed";
    hooks.panel = null;
    const { scene, launch, save } = mountScene();
    scene.create();
    await vi.waitFor(() => expect(hooks.panel).not.toBeNull());
    expect(launch.onShopStockChanged).toHaveBeenCalledOnce();
    expect(hooks.panel!.getSave()).toBe(save);
    const next = { ...save, gold: 1 };
    hooks.panel!.onGear(next);
    expect(launch.onGearChanged).toHaveBeenCalledWith(next);
  });

  it("reopens on wake when the panel is kept, or remounts when it is gone", async () => {
    hooks.artReady = true;
    hooks.stockMode = "same";
    hooks.panel = null;
    const { scene, events } = mountScene();
    scene.create();
    await vi.waitFor(() => expect(hooks.panel).not.toBeNull());
    const panel = hooks.panel!.instance;
    const reopen = panel.reopen;
    panel.reopen = vi.fn(reopen);
    events.emit("wake", scene, {
      shop: "blacksmith",
      getSave: () => bareSave(),
      onGearChanged: vi.fn(),
      onShopStockChanged: vi.fn(),
    });
    expect(panel.reopen).toHaveBeenCalledOnce();
    events.emit("wake", scene, {
      shop: "trader",
      getSave: () => bareSave(),
      onGearChanged: vi.fn(),
      onShopStockChanged: vi.fn(),
    });
    await vi.waitFor(() =>
      expect(vi.mocked(ShopPanel).mock.calls.length).toBe(2),
    );
    (scene as unknown as { panel: unknown }).panel = null;
    hooks.panel = null;
    events.emit("wake", scene, {
      shop: "blacksmith",
      getSave: () => bareSave(),
      onGearChanged: vi.fn(),
      onShopStockChanged: vi.fn(),
    });
    await vi.waitFor(() => expect(hooks.panel).not.toBeNull());
  });

  it("parks the interior when the shop sheet dismisses", async () => {
    hooks.artReady = true;
    hooks.panel = null;
    const { scene } = mountScene();
    scene.create();
    await vi.waitFor(() => expect(hooks.panel).not.toBeNull());
    hooks.panel!.dismiss();
    expect(sleepTownSetupScene).toHaveBeenCalledWith(scene);
  });

  it("reuses an in-flight mount when woken again before art finishes", async () => {
    hooks.artReady = false;
    hooks.ensureArt.mockImplementation(() => new Promise(() => {}));
    const { scene, events, launch } = mountScene();
    scene.create();
    events.emit("wake", scene, launch);
    await Promise.resolve();
    expect(vi.mocked(ShopPanel)).not.toHaveBeenCalled();
  });

  it("does not mount when the scene is inactive", async () => {
    hooks.artReady = true;
    const { scene } = mountScene({ isActive: () => false });
    scene.create();
    await Promise.resolve();
    expect(vi.mocked(ShopPanel)).not.toHaveBeenCalled();
  });

  it("reports no tap targets before the shop sheet mounts", () => {
    const { scene } = mountScene();
    expect(scene.e2eGetUiTapTargets()).toEqual({});
    expect(scene.e2eIsOpen()).toBe(false);
  });

  it("prefetches town assets while the interior scene is running", async () => {
    hooks.artReady = true;
    hooks.panel = null;
    const { scene } = mountScene();
    scene.create();
    await vi.waitFor(() => expect(hooks.panel).not.toBeNull());
    scene.update(0, 16);
    expect(pumpPausedTownPrefetch).toHaveBeenCalled();
  });

  it("skips town prefetch when Town is not registered", async () => {
    hooks.artReady = true;
    const { scene } = mountScene();
    (scene as unknown as { scene: { get: (k: string) => null } }).scene.get =
      () => null;
    scene.create();
    await vi.waitFor(() => expect(hooks.panel).not.toBeNull());
    vi.mocked(pumpPausedTownPrefetch).mockClear();
    scene.update(0, 16);
    expect(pumpPausedTownPrefetch).not.toHaveBeenCalled();
  });

  it("does not rebuild the shop panel while it is already open", async () => {
    hooks.artReady = true;
    hooks.panel = null;
    const { scene } = mountScene();
    scene.create();
    await vi.waitFor(() => expect(hooks.panel).not.toBeNull());
    const builds = vi.mocked(ShopPanel).mock.calls.length;
    hooks.artReady = false;
    hooks.ensureArt.mockImplementation(() => new Promise(() => {}));
    await (scene as unknown as { mount: () => Promise<void> }).mount();
    expect(vi.mocked(ShopPanel).mock.calls.length).toBe(builds);
    await (
      scene as unknown as { mountInner: () => Promise<void> }
    ).mountInner();
    expect(vi.mocked(ShopPanel).mock.calls.length).toBe(builds);
  });

  it("does not remount when Retry is pressed on an open shop sheet", async () => {
    hooks.artReady = false;
    hooks.ensureArt.mockRejectedValueOnce(new Error("offline"));
    hooks.fatal.length = 0;
    hooks.panel = null;
    const { scene } = mountScene();
    scene.create();
    await vi.waitFor(() => expect(hooks.fatal).toHaveLength(1));
    hooks.artReady = true;
    hooks.ensureArt.mockResolvedValueOnce(undefined);
    hooks.fatal[0]?.onRetry?.();
    await vi.waitFor(() => expect(hooks.panel).not.toBeNull());
    const builds = vi.mocked(ShopPanel).mock.calls.length;
    hooks.fatal[0]?.onRetry?.();
    await Promise.resolve();
    expect(vi.mocked(ShopPanel).mock.calls.length).toBe(builds);
  });

  it("exposes e2e helpers while the shop sheet is open", async () => {
    hooks.artReady = true;
    const { scene } = mountScene();
    scene.create();
    await vi.waitFor(() => expect(hooks.panel).not.toBeNull());
    expect(scene.e2eIsOpen()).toBe(true);
    expect(scene.e2eGetUiTapTargets()).toEqual({
      "shop-close": { x: 1, y: 2 },
    });
  });

  it("ignores load errors after the scene stops", async () => {
    hooks.artReady = false;
    hooks.ensureArt.mockRejectedValueOnce(new Error("offline"));
    const { scene } = mountScene({ isActive: () => false });
    scene.create();
    await Promise.resolve();
    expect(hooks.fatal).toHaveLength(0);
  });

  it("drops panel state on shutdown", async () => {
    hooks.artReady = true;
    hooks.panel = null;
    const { scene, events } = mountScene();
    scene.create();
    await vi.waitFor(() => expect(hooks.panel).not.toBeNull());
    events.emit("shutdown");
    expect((scene as unknown as { panel: unknown }).panel).toBeNull();
    expect(scene.e2eGetUiTapTargets()).toEqual({});
  });
});
