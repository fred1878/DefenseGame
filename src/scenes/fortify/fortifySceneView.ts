import type Phaser from "phaser";
import { getDataStore } from "../../core/registryKeys";
import {
  FORTIFY_INSPECTED_FLAG,
  saveHasFlag,
} from "../../core/save/dayTonightFlags";
import type { SaveGame } from "../../core/save/saveTypes";
import type { FortifyController } from "../../structures/fortifyController";
import {
  structureBuildCost,
  type StructureUpgradeQuote,
  YARD_BUILDING_ID,
  yardLevel,
} from "../../structures/structureEconomy";
import { nightRepairDiscountPct } from "../../systems/applyNightBuffMods";
import {
  materialCount,
  trapChargeDiscount,
  trapChargeRepairDiscountPct,
} from "../../systems/materialCaps";
import { wonNightWearCost } from "../../structures/structureNightEnd";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  levelStats,
  type PlacedStructure,
  type StructureDef,
  type StructureLevelStats,
} from "../../structures/structureTypes";
import { chokeSpikeUids } from "../../structures/chokePoint";
import type { FortifyUiView } from "./FortifyUi";

/** What the footer needs from the scene's editor state. */
export type FortifyViewInput = {
  ctl: FortifyController;
  registry: Phaser.Data.DataManager;
  /** Sandbox session, or null on the base layout. */
  sandbox: { name: string } | null;
  hint: string;
  /** Route preview summary shown when `hint` is empty. */
  routeHint?: string;
};

/** Repaint model for the Fortify header and build sheet. */
export function fortifyUiView(p: FortifyViewInput): FortifyUiView {
  const cfg = getStructuresConfig();
  const save: SaveGame = p.ctl.save;
  const store = getDataStore(p.registry);
  const level = yardLevel(save);
  const up = store.buildings[YARD_BUILDING_ID];
  const next =
    up && level < up.maxLevel ? (up.costByLevel[level] ?? null) : null;
  const sel = p.ctl.selected();
  const cap = p.ctl.capacity();
  return {
    gold: save.gold,
    yardLevel: level,
    yardMax: up?.maxLevel ?? level,
    yardUpgradeCost: next,
    used: cap.used,
    cap: cap.cap,
    stone: materialCount(save, "stone"),
    mortar: materialCount(save, "mortar"),
    resin: materialCount(save, "resin"),
    trapChargeDiscount: trapChargeDiscount(save),
    palette: p.ctl.paletteTypes().map((typeId) => ({
      typeId,
      cost: structureBuildCost(cfg, typeId, save),
      armed: p.ctl.armedType === typeId,
    })),
    card: sel ? fortifyCardView(p.ctl, sel, p.sandbox !== null) : null,
    repairCost: p.sandbox === null ? p.ctl.repairCost() : 0,
    wearCost:
      p.sandbox === null
        ? wonNightWearCost(
            cfg,
            save.defense.structures,
            nightRepairDiscountPct(save),
            trapChargeRepairDiscountPct(save),
          )
        : 0,
    sandbox: p.sandbox,
    hint: p.hint || p.routeHint || "",
  };
}

/** Default yard hint after a Fortify inspector visit. */
export function fortifyInspectorHint(
  save: SaveGame,
  repairCost: number,
  sandbox: boolean,
): string {
  if (sandbox || !saveHasFlag(save, FORTIFY_INSPECTED_FLAG)) return "";
  return repairCost > 0
    ? `Inspector: repairs cost ${repairCost}g tonight`
    : "Inspector: the yard is sound";
}

/** Selection card of the build sheet. */
export function fortifyCardView(
  ctl: FortifyController,
  sel: PlacedStructure,
  sandbox: boolean,
): NonNullable<FortifyUiView["card"]> {
  const cfg = getStructuresConfig();
  const def = cfg.types[sel.typeId];
  const stats = levelStats(def, sel.level);
  const isChoke =
    sel.typeId === "spike_trap" &&
    sel.ruined !== true &&
    chokeSpikeUids(
      cfg,
      ctl.save.defense.structures.map((s) => ({
        uid: s.uid,
        typeId: s.typeId,
        tileX: s.tileX,
        tileY: s.tileY,
        alive: s.ruined !== true && (!cfg.types[s.typeId].solid || s.hp > 0),
      })),
    ).has(sel.uid);
  return {
    title: `${def.label} · L${sel.level}`,
    detail: cardDetail(sel, def, stats, isChoke),
    refund: sandbox ? 0 : ctl.sellRefund(),
    hpRatio: sel.ruined === true ? null : hpBarRatio(sel, def, stats),
    repairCost: sandbox ? 0 : ctl.selectedRepairCost(),
    rebuildCost: ctl.rebuildCost(),
    upgrade: upgradeView(ctl.upgradeQuote()),
  };
}

/** Health fill of the card, or null when the type has no HP. */
function hpBarRatio(
  sel: PlacedStructure,
  def: StructureDef,
  stats: StructureLevelStats,
): number | null {
  if (!def.solid || stats.hp <= 0) return null;
  return Math.max(0, Math.min(1, sel.hp / stats.hp));
}

/** Stat summary under the name: HP, uses, damage. */
function cardDetail(
  sel: PlacedStructure,
  def: StructureDef,
  stats: StructureLevelStats,
  isChoke = false,
): string {
  if (sel.ruined === true) return "Destroyed";
  const parts: string[] = [];
  if (hpBarRatio(sel, def, stats) !== null) {
    parts.push(`HP ${Math.round(sel.hp)}/${stats.hp}`);
  }
  if (stats.charges !== undefined && stats.charges > 0) {
    parts.push(`Uses ${sel.charges ?? stats.charges}/${stats.charges}`);
  }
  if (isChoke) {
    parts.push("Choke (+25% dmg, 25% slow)");
  }
  if (stats.rangeWu !== undefined && stats.damage !== undefined) {
    const dps = stats.damage / ((stats.cooldownMs ?? 700) / 1000);
    const pierce = (stats.pierce ?? 1) > 1 ? ` · hits ${stats.pierce}` : "";
    parts.push(`${stats.damage} dmg · ${dps.toFixed(0)} dps${pierce}`);
  }
  return parts.join("  ·  ");
}

function upgradeView(
  q: StructureUpgradeQuote | null,
): NonNullable<FortifyUiView["card"]>["upgrade"] {
  return q ? { cost: q.cost, toLevel: q.toLevel, locked: q.blocked } : null;
}
