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
  WALL_DEFENSE_AUTO_LABEL,
  withWallDefenseChoice,
} from "../../systems/wallDefenses";
import { getWallDefensesConfig } from "../../wallDefenses/wallDefensesConfig";
import type { WallDefenseId } from "../../wallDefenses/wallDefenseTypes";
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
  /** A purchase or a tier pick: persist it and play the feedback. */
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
      choose: (defenseId, level) => this.choose(defenseId, level),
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

  /**
   * Pick an unlocked tier (or Auto) for a multi-tier defense: free, saved at
   * once, and the sheet repaints on the new tier.
   */
  private choose(defenseId: string, level: number | null): void {
    const id = defenseId as WallDefenseId;
    const save = this.hooks.getSave();
    const next = withWallDefenseChoice(
      save.wallDefenseChoices,
      id,
      level,
      save.buildings.wall ?? 0,
    );
    // The pure rule returns the saved map unchanged on a no-op pick.
    if (next === save.wallDefenseChoices) return;
    const nextSave: SaveGame = { ...save };
    if (next === undefined) delete nextSave.wallDefenseChoices;
    else nextSave.wallDefenseChoices = next;
    this.hooks.onSaveChange(nextSave, choiceMessage(id, level));
    this.show();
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
    for (const choice of taps.choices) {
      const suffix = choice.level === null ? "auto" : choice.level;
      addTapTarget(
        out,
        `wall-upgrade-tier-${choice.defenseId}-${suffix}`,
        choice.tap,
      );
    }
    return out;
  }
}

/** Status line for a picked tier ("Wall Sentry set to Twin Sentries."). */
function choiceMessage(id: WallDefenseId, level: number | null): string {
  const cfg = getWallDefensesConfig();
  if (level === null) {
    return `${cfg[id].label} set to ${WALL_DEFENSE_AUTO_LABEL}.`;
  }
  const tier = cfg[id].tiers.find((t) => t.level === level)!;
  return `${cfg[id].label} set to ${tier.name}.`;
}
