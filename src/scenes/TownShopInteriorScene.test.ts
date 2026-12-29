import { describe, expect, it, vi } from "vitest";
import type { SaveGame } from "../core/save/saveTypes";
import { REGISTRY_DATA_STORE_KEY } from "../core/registryKeys";
import { FakeEmitter } from "../test/fakeInput";
import { asScene, fakeScene } from "../test/fakeScene";
import { TOWN_INTERIOR_TEXTURE } from "../content/townInteriorAssets";

const hooks = vi.hoisted(() => ({
  artReady: false,
  ensureArt: vi.fn(() => Promise.resolve()),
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
  ensureTownInteriorArt: (...args: unknown[]) => hooks.ensureArt(...args),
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
  sleepTownSetupScene,
} from "./town/townSetupSceneLifecycle";

function bareSave(): SaveGame {
  return {
    gold: 5000,
    night: 1,
    gear: { items: [], equipped: {} },
    shops: {},
    quests: { active: [], completed: [] },
    buildings: {},
    talents: {},
    stats: {},
    outings: [],
    calendar: null,
  } as SaveGame;
}

function mountScene(opts?: { active?: boolean }) {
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
      isActive: () => opts?.active ?? true,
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
    const next = { ...save, gold: 1 };
    hooks.panel?.onGear(next);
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
      shop: "trader",
      getSave: () => bareSave(),
      onGearChanged: vi.fn(),
      onShopStockChanged: vi.fn(),
    });
    expect(panel.reopen).toHaveBeenCalledOnce();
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
    hooks.panel?.dismiss();
    expect(sleepTownSetupScene).toHaveBeenCalledWith(scene);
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
