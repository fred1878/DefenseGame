import Phaser from "phaser";
import { GAME } from "../config";
import {
  TOWN_INTERIOR_SHOP_BAND_TOP,
  TOWN_INTERIOR_TEXTURE,
} from "../content/townInteriorAssets";
import { getGearCatalog } from "../gear/gearCatalog";
import { getLootConfig } from "../gear/loot";
import { defaultShopContext, ensureShopStock } from "../gear/shops";
import { createRng, randomSeed } from "../core/rng";
import { getDataStore } from "../core/registryKeys";
import type { SaveGame } from "../core/save/saveTypes";
import { configureSceneInput } from "../input/inputTuning";
import { ShopPanel } from "../ui/panels/ShopPanel";
import type { GearPanelContext } from "../ui/gearPanel/gearPanelLogic";
import { reportFatal } from "../ui/panels/FatalErrorPanel";
import {
  closeTownSetupScene,
  pumpPausedTownPrefetch,
  sleepTownSetupScene,
  TOWN_SHOP_INTERIOR_SCENE_KEY,
  type TownShopInteriorLaunchData,
} from "./town/townSetupSceneLifecycle";
import {
  ensureTownInteriorArt,
  isTownInteriorArtReady,
} from "./loading/GameAssetLoader";

/**
 * A small interior scene for the blacksmith or night-market stall: the room
 * fills the canvas and the shop sheet sits on the counter. Town stays paused
 * underneath.
 */
export class TownShopInteriorScene extends Phaser.Scene {
  private launch!: TownShopInteriorLaunchData;
  private panel: ShopPanel | null = null;
  private interior: Phaser.GameObjects.Image | null = null;
  private town: Phaser.Scene | null = null;
  private mountPromise: Promise<void> | null = null;

  constructor() {
    super({ key: TOWN_SHOP_INTERIOR_SCENE_KEY });
  }

  init(data: TownShopInteriorLaunchData): void {
    this.launch = data;
  }

  create(): void {
    this.town = this.scene.get("Town") ?? null;
    configureSceneInput(this);
    void this.mount();
    this.events.on("wake", (_s: unknown, data: TownShopInteriorLaunchData) => {
      const sameShop = this.launch?.shop === data.shop;
      this.launch = data;
      if (this.panel && sameShop) {
        this.syncInteriorArt();
        this.panel.reopen();
      } else {
        this.panel?.destroy();
        this.panel = null;
        void this.mount();
      }
    });
    this.events.on("shutdown", () => {
      this.town = null;
      this.panel?.destroy();
      this.panel = null;
      this.interior?.destroy();
      this.interior = null;
    });
  }

  override update(_time: number, _delta: number): void {
    if (this.town) pumpPausedTownPrefetch(this.town);
  }

  e2eGetUiTapTargets(): Record<string, { x: number; y: number }> {
    return this.panel?.e2eTapTargets() ?? {};
  }

  e2eIsOpen(): boolean {
    return this.panel?.isOpen ?? false;
  }

  private syncInteriorArt(): void {
    const shop = this.launch.shop;
    const key = TOWN_INTERIOR_TEXTURE[shop];
    if (this.interior?.texture.key === key) return;
    this.interior?.destroy();
    this.interior = this.add
      .image(0, 0, key)
      .setOrigin(0, 0)
      .setDisplaySize(GAME.width, GAME.height)
      .setScrollFactor(0)
      .setDepth(0);
  }

  private mount(): Promise<void> {
    if (this.panel?.isOpen) return Promise.resolve();
    if (this.mountPromise) return this.mountPromise;
    this.mountPromise = this.mountInner().finally(() => {
      this.mountPromise = null;
    });
    return this.mountPromise;
  }

  private async mountInner(): Promise<void> {
    if (this.panel?.isOpen) return;
    const shop = this.launch.shop;
    if (!isTownInteriorArtReady(this, shop)) {
      try {
        await ensureTownInteriorArt(this, shop);
      } catch (err) {
        if (!this.scene.isActive()) return;
        reportFatal(this, {
          title: "Could not load shop interior",
          message: "Check your connection and try again.",
          error: err,
          onRetry: () => this.mount(),
          onClose: () => closeTownSetupScene(this),
        });
        return;
      }
    }
    if (!this.scene.isActive()) return;
    this.syncInteriorArt();

    const store = getDataStore(this.registry);
    const catalog = getGearCatalog();
    const ctx: GearPanelContext = {
      catalog,
      loot: getLootConfig(),
      registry: this.registry,
      shopBandTop: TOWN_INTERIOR_SHOP_BAND_TOP,
      shop: {
        id: shop,
        ctx: defaultShopContext(catalog),
        buildings: store.buildings,
        rng: createRng(randomSeed()),
      },
    };
    const rng = ctx.shop!.rng!;
    const before = this.launch.getSave();
    const stocked = ensureShopStock(before, ctx.shop!.ctx, rng);
    if (stocked !== before) this.launch.onShopStockChanged(stocked);

    this.panel = new ShopPanel(
      this,
      () => this.launch.getSave(),
      this.onGearChanged,
      () => this.dismiss(),
      ctx,
    );
  }

  private readonly onGearChanged = (save: SaveGame): void => {
    this.launch.onGearChanged(save);
  };

  private dismiss(): void {
    this.panel?.close();
    sleepTownSetupScene(this);
  }
}
