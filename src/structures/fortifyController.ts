import { attachedSpikeUids } from "./spikeMount";
import { defenseFieldTiles } from "../config/defense";
import type { EconomyPolicy } from "../core/economyPolicy";
import type { SaveGame } from "../core/save/saveTypes";
import { nightRepairDiscountPct } from "../systems/applyNightBuffMods";
import {
  type MaterialSpendResult,
  spendMortar,
  spendResin,
  spendStone,
  trapChargeRepairDiscountPct,
} from "../systems/materialCaps";
import {
  buildBand,
  isTypeUnlocked,
  type PlacementError,
  type PlacementRules,
  placementMap,
  structureCap,
  terrainPlacementMap,
  validatePlacement,
} from "./placement";
import {
  baseRules,
  moveProblem,
  moveStructure,
  placeStructure,
  rebuildStructure,
  repairAllFullCost,
  repairAllStructures,
  repairStructure,
  sellStructure,
  structureBuildCost,
  structureRebuildCost,
  structureRepairCost,
  structureSellRefund,
  type StructureUpgradeQuote,
  structureUpgradeQuote,
  upgradeStructure,
} from "./structureEconomy";
import {
  type PlacedStructure,
  STRUCTURE_TYPE_IDS,
  type StructureTypeId,
  type StructuresConfig,
} from "./structureTypes";

export type FortifyTileState = "free" | "occupied" | "blocked";

/** What a tap on a field tile did (for the toast and the e2e API). */
export type FortifyTapOutcome =
  | { kind: "placed"; uid: string; message: string }
  | { kind: "moved"; uid: string; message: string }
  | { kind: "selected"; uid: string; message: string }
  | { kind: "deselected"; message: string }
  | { kind: "capRaised"; message: string }
  | { kind: "discountSet"; message: string }
  | { kind: "refused"; message: string };

/**
 * Pure state machine behind the Fortify screen: which type is armed, which
 * structure is selected or being moved, and every save-changing action.
 * The Phaser scene only renders this state and forwards taps.
 */
export class FortifyController {
  save: SaveGame;
  /** Type armed for placing (tap a free tile to build). */
  armedType: StructureTypeId | null = null;
  selectedUid: string | null = null;
  /** Structure being dragged: it lands where the pointer is released. */
  movingUid: string | null = null;

  /**
   * `sandboxRules` set: a sandbox layout editor (every type and tier, the
   * widest band, `sandboxMaxStructures`); otherwise the base layout under the
   * save's Yard level.
   */
  constructor(
    private readonly cfg: StructuresConfig,
    save: SaveGame,
    private readonly onChange: (save: SaveGame) => void,
    private readonly policy?: EconomyPolicy,
    private readonly sandboxRules?: PlacementRules,
  ) {
    this.save = save;
  }

  /** Placement rules right now (the base follows Yard upgrades). */
  rules(): PlacementRules {
    return this.sandboxRules ?? baseRules(this.save);
  }

  /** Types listed in the palette (unlocked by the current Yard level). */
  paletteTypes(): StructureTypeId[] {
    const rules = this.rules();
    return STRUCTURE_TYPE_IDS.filter((id) =>
      isTypeUnlocked(this.cfg, id, rules),
    );
  }

  selected(): PlacedStructure | undefined {
    return this.save.defense.structures.find((s) => s.uid === this.selectedUid);
  }

  structureAt(tileX: number, tileY: number): PlacedStructure | undefined {
    return this.save.defense.structures.find((s) => {
      const def = this.cfg.types[s.typeId];
      return (
        tileX >= s.tileX &&
        tileX < s.tileX + def.w &&
        tileY >= s.tileY &&
        tileY < s.tileY + def.h
      );
    });
  }

  /** Band, rock and hero-clearing state of a tile, for the overlay. */
  tileState(tileX: number, tileY: number): FortifyTileState {
    if (this.structureAt(tileX, tileY)) return "occupied";
    const probe = validatePlacement(this.cfg, this.rules(), [], {
      typeId: "palisade",
      tileX,
      tileY,
      level: 1,
    });
    return probe === null ? "free" : "blocked";
  }

  /** Tiles the map forbids (band, rocks, hero clearing), row-major. */
  terrainMap(): (PlacementError | null)[] {
    return terrainPlacementMap(this.cfg, this.rules());
  }

  /**
   * What a tap would place right now: the armed type on the whole layout, or
   * the structure being moved against everything else. Null when neither.
   */
  private placing(): {
    typeId: StructureTypeId;
    existing: readonly PlacedStructure[];
  } | null {
    const all = this.save.defense.structures;
    if (this.movingUid) {
      const moving = all.find((s) => s.uid === this.movingUid);
      if (moving) {
        return {
          typeId: moving.typeId,
          existing: all.filter((s) => s.uid !== this.movingUid),
        };
      }
    }
    return this.armedType ? { typeId: this.armedType, existing: all } : null;
  }

  /** Verdict per anchor tile for what is being placed (null: nothing armed or moving). */
  placementMap(): (PlacementError | null)[] | null {
    const p = this.placing();
    if (!p) return null;
    if (this.movingUid) {
      const { cols, rows } = defenseFieldTiles();
      const out: (PlacementError | null)[] = [];
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) out.push(this.placementProblem(x, y));
      }
      return out;
    }
    return placementMap(this.cfg, this.rules(), p.existing, p.typeId);
  }

  /** Why the armed (or moving) type cannot go on this tile right now (null: it can). */
  placementProblem(tileX: number, tileY: number): PlacementError | null {
    const p = this.placing();
    if (!p) return null;
    if (this.movingUid) {
      return moveProblem(
        this.cfg,
        this.save,
        this.movingUid,
        tileX,
        tileY,
        this.rules(),
      );
    }
    return validatePlacement(this.cfg, this.rules(), p.existing, {
      typeId: p.typeId,
      tileX,
      tileY,
      level: 1,
    });
  }

  /** Footprint size of what is being placed (for the hover ghost). */
  placingSize(): { w: number; h: number } | null {
    const p = this.placing();
    if (!p) return null;
    const def = this.cfg.types[p.typeId];
    return { w: def.w, h: def.h };
  }

  armType(typeId: StructureTypeId | null): void {
    this.armedType = typeId;
    this.selectedUid = null;
    this.movingUid = null;
  }

  select(uid: string | null): void {
    this.selectedUid = uid;
    this.movingUid = null;
    if (uid) this.armedType = null;
  }

  /** Price of the armed type, for the footer. */
  armedCost(): number {
    return this.armedType
      ? structureBuildCost(this.cfg, this.armedType, this.save)
      : 0;
  }

  sellRefund(): number {
    const s = this.selected();
    if (!s) return 0;
    const attached = new Set(
      attachedSpikeUids(this.save.defense.structures, s.uid),
    );
    return this.save.defense.structures
      .filter((x) => x.uid === s.uid || attached.has(x.uid))
      .reduce((sum, x) => sum + structureSellRefund(this.cfg, x), 0);
  }

  /** Gold "Repair all" costs right now (0: nothing to repair or rebuild). */
  repairCost(): number {
    return repairAllFullCost(
      this.cfg,
      this.save.defense.structures,
      nightRepairDiscountPct(this.save),
      trapChargeRepairDiscountPct(this.save),
    );
  }

  /** Gold to rebuild the selected ruin, or null when the selection is not a ruin. */
  rebuildCost(): number | null {
    const s = this.selected();
    return s && s.ruined === true
      ? structureRebuildCost(
          this.cfg,
          s,
          trapChargeRepairDiscountPct(this.save),
        )
      : null;
  }

  /** Next-tier quote for the selected structure (null: none selected, a ruin, or top tier). */
  upgradeQuote(): StructureUpgradeQuote | null {
    const s = this.selected();
    return s
      ? structureUpgradeQuote(this.cfg, this.save, s, this.rules())
      : null;
  }

  upgradeSelected(): FortifyTapOutcome {
    if (!this.selectedUid) {
      return { kind: "refused", message: "Select a structure" };
    }
    const r = upgradeStructure(
      this.cfg,
      this.save,
      this.selectedUid,
      this.policy,
      this.rules(),
    );
    if (!r.ok) return { kind: "refused", message: r.message };
    this.commit(r.save);
    return { kind: "selected", uid: this.selectedUid, message: r.message };
  }

  /** Spend one stone to raise the structure slot cap for the current Yard level. */
  raiseStoneCap(): FortifyTapOutcome {
    return this.spendCap(spendStone, "capRaised");
  }

  /** Spend one mortar to add one build-band row. */
  raiseMortarCap(): FortifyTapOutcome {
    return this.spendCap(spendMortar, "capRaised");
  }

  /** Spend one resin to set the trap charge discount flag. */
  spendResin(): FortifyTapOutcome {
    return this.spendCap(spendResin, "discountSet");
  }

  private spendCap(
    spend: (save: SaveGame, qty?: number) => MaterialSpendResult,
    kind: "capRaised" | "discountSet",
  ): FortifyTapOutcome {
    const r = spend(this.save, 1);
    if (!r.ok) return { kind: "refused", message: r.message };
    this.commit(r.save);
    return { kind, message: r.message };
  }

  /** Gold repairing just the selected structure costs right now (0: none, a ruin, or undamaged). */
  selectedRepairCost(): number {
    const s = this.selected();
    return s
      ? structureRepairCost(
          this.cfg,
          s,
          nightRepairDiscountPct(this.save),
          trapChargeRepairDiscountPct(this.save),
        )
      : 0;
  }

  /** Repair the selected structure only (HP and charges), leaving the rest alone. */
  repairSelected(): FortifyTapOutcome {
    if (!this.selectedUid) {
      return { kind: "refused", message: "Select a structure" };
    }
    const r = repairStructure(
      this.cfg,
      this.save,
      this.selectedUid,
      this.policy,
      nightRepairDiscountPct(this.save),
    );
    if (!r.ok) return { kind: "refused", message: r.message };
    this.commit(r.save);
    return { kind: "selected", uid: this.selectedUid, message: r.message };
  }

  repairAll(): FortifyTapOutcome {
    const r = repairAllStructures(
      this.cfg,
      this.save,
      this.policy,
      nightRepairDiscountPct(this.save),
    );
    if (!r.ok) return { kind: "refused", message: r.message };
    this.commit(r.save);
    return { kind: "deselected", message: r.message };
  }

  rebuildSelected(): FortifyTapOutcome {
    if (!this.selectedUid) {
      return { kind: "refused", message: "Select a ruin" };
    }
    const r = rebuildStructure(
      this.cfg,
      this.save,
      this.selectedUid,
      this.policy,
    );
    if (!r.ok) return { kind: "refused", message: r.message };
    this.commit(r.save);
    return { kind: "selected", uid: this.selectedUid, message: r.message };
  }

  capacity(): { used: number; cap: number } {
    return {
      used: this.save.defense.structures.length,
      cap: structureCap(this.cfg, this.rules()),
    };
  }

  /** Band rows for the overlay. */
  band(): { rowMin: number; rowMax: number } {
    return buildBand(this.cfg, this.rules());
  }

  /** Pick a structure up for a drag: it follows the pointer until dropped. */
  beginDragMove(uid: string): boolean {
    const s = this.save.defense.structures.find((x) => x.uid === uid);
    if (!s || s.ruined === true) return false;
    this.selectedUid = uid;
    this.movingUid = uid;
    this.armedType = null;
    return true;
  }

  /** End a drag with the structure left where it was. */
  cancelDrag(): void {
    this.movingUid = null;
  }

  sellSelected(): FortifyTapOutcome {
    if (!this.selectedUid)
      return { kind: "refused", message: "Select a structure" };
    const r = sellStructure(this.cfg, this.save, this.selectedUid);
    if (!r.ok) return { kind: "refused", message: r.message };
    this.commit(r.save);
    this.selectedUid = null;
    this.movingUid = null;
    return { kind: "deselected", message: r.message };
  }

  /** Apply a new save (Yard upgrade bought, etc.) and refresh derived state. */
  replaceSave(save: SaveGame): void {
    this.commit(save);
  }

  tap(tileX: number, tileY: number): FortifyTapOutcome {
    const here = this.structureAt(tileX, tileY);
    if (here) {
      this.select(here.uid);
      return {
        kind: "selected",
        uid: here.uid,
        message: this.cfg.types[here.typeId].label,
      };
    }
    if (this.armedType) {
      const r = placeStructure(
        this.cfg,
        this.save,
        this.armedType,
        tileX,
        tileY,
        this.policy,
        this.rules(),
      );
      if (!r.ok) return { kind: "refused", message: r.message };
      this.commit(r.save);
      return { kind: "placed", uid: r.uid, message: r.message };
    }
    if (this.selectedUid) {
      this.selectedUid = null;
      return { kind: "deselected", message: "" };
    }
    return { kind: "refused", message: "Pick a structure below" };
  }

  /** Drop the dragged structure on a tile: a refused tile leaves it where it was. */
  dropDragged(tileX: number, tileY: number): FortifyTapOutcome {
    const uid = this.movingUid;
    if (!uid) return { kind: "refused", message: "Nothing is being moved" };
    this.movingUid = null;
    const r = moveStructure(
      this.cfg,
      this.save,
      uid,
      tileX,
      tileY,
      this.rules(),
    );
    if (!r.ok) return { kind: "refused", message: r.message };
    this.commit(r.save);
    return { kind: "moved", uid, message: r.message };
  }

  private commit(save: SaveGame): void {
    this.save = save;
    this.onChange(save);
  }
}
