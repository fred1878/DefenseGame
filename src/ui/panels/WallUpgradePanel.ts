import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import type { BuildingDef } from "../../core/data/DataStore";
import type { EconomyPolicy } from "../../core/economyPolicy";
import type { SaveGame } from "../../core/save/saveTypes";
import { INPUT_MODALITY } from "../../input/inputModality";
import {
  acquireModalInput,
  type ModalInputLease,
} from "../../input/modalBackdrop";
import { upgradeWall } from "../../systems/townBuildingMenu";
import {
  createShopUpgradeSheet,
  type ShopUpgradeSheet,
} from "../gearPanel/shopUpgradeSheet";
import { SHOP_SKINS } from "../theme/shopTheme";
import { addTapTarget, type E2eTapTargets } from "./panelE2E";
import { wallUpgradeView } from "./wallUpgradeView";

export type WallUpgradePanelHooks = {
  getSave: () => SaveGame;
  /** Building defs from `buildings.json`. */
  buildings: Readonly<Record<string, BuildingDef>>;
  /** The level just bought: persist it and play the purchase feedback. */
  onSaveChange: (save: SaveGame, message: string) => void;
  onDismiss?: () => void;
};

/**
 * The wall's upgrade confirmation panel, over Town. It wears the same sheet as
 * the trader and blacksmith: the wall's level, its HP today against the next
 * level, the price, and a confirm that pays before anything changes. A tap on
 * the Witchlight Beacon opens it; it holds the modal input until it closes.
 */
export class WallUpgradePanel {
  private readonly sheet: ShopUpgradeSheet;
  private lease: ModalInputLease | null = null;
  private tornDown = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly hooks: WallUpgradePanelHooks,
    private readonly policy?: EconomyPolicy,
  ) {
    this.sheet = createShopUpgradeSheet(scene, SHOP_SKINS.blacksmith, {
      confirm: () => this.confirm(),
      close: () => this.destroy(),
    });
    const view = this.sheetView();
    if (!view) {
      // No wall levels in the data: nothing to show, so hand the tap back.
      this.tornDown = true;
      hooks.onDismiss?.();
      return;
    }
    playUiSfx(scene, "panelOpen");
    this.lease = acquireModalInput(scene, INPUT_MODALITY.townWallUpgrade);
    this.sheet.open(view);
  }

  private sheetView(opts: { bought?: number | undefined } = {}) {
    return wallUpgradeView(
      this.hooks.getSave(),
      this.hooks.buildings.wall,
      this.policy,
      opts,
    );
  }

  /** Repaint the sheet, or close it when the wall data has gone. */
  private show(opts: { bought?: number | undefined } = {}): void {
    const view = this.sheetView(opts);
    if (view) this.sheet.open(view);
    else this.destroy();
  }

  /** Confirm: pay for the level, then keep the sheet open on what it bought. */
  private confirm(): void {
    const r = upgradeWall(
      this.hooks.buildings,
      this.hooks.getSave(),
      this.policy,
    );
    if (r.result.kind !== "upgraded" && r.result.kind !== "capRaised") {
      // Refused (price changed): keep the sheet open on the refusal.
      this.show();
      return;
    }
    this.hooks.onSaveChange(r.save, r.result.message);
    if (r.result.kind === "upgraded") {
      this.show({ bought: r.save.buildings.wall });
    } else {
      this.show();
    }
  }

  /** Close and tear the sheet down; safe to call twice (teardown + close tap). */
  destroy(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    this.sheet.destroy();
    this.lease?.release();
    this.lease = null;
    playUiSfx(this.scene, "panelClose");
    this.hooks.onDismiss?.();
  }

  e2eTapTargets(): E2eTapTargets {
    const out: E2eTapTargets = {};
    const taps = this.sheet.taps();
    if (!taps) return out;
    addTapTarget(out, "wall-upgrade-close", taps.close);
    addTapTarget(out, "wall-upgrade-confirm", taps.confirm);
    addTapTarget(out, "wall-upgrade-done", taps.done);
    return out;
  }
}
