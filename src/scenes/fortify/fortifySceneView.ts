import type Phaser from "phaser";
import { getDataStore } from "../../core/registryKeys";
import type { SaveGame } from "../../core/save/saveTypes";
import type { FortifyController } from "../../structures/fortifyController";
import {
  structureBuildCost,
  type StructureUpgradeQuote,
  YARD_BUILDING_ID,
  yardLevel,
} from "../../structures/structureEconomy";
import { getStructuresConfig } from "../../structures/structuresConfig";
import {
  levelStats,
  type PlacedStructure,
} from "../../structures/structureTypes";
import type { FortifyUiView } from "./FortifyUi";

/** What the footer needs from the scene's editor state. */
export type FortifyViewInput = {
  ctl: FortifyController;
  registry: Phaser.Data.DataManager;
  /** Sandbox session, or null on the base layout. */
  sandbox: { name: string } | null;
  hint: string;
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
    palette: p.ctl.paletteTypes().map((typeId) => ({
      typeId,
      cost: structureBuildCost(cfg, typeId),
      armed: p.ctl.armedType === typeId,
    })),
    card: sel ? fortifyCardView(p.ctl, sel, p.sandbox !== null) : null,
    repairCost: p.sandbox === null ? p.ctl.repairCost() : 0,
    sandbox: p.sandbox,
    hint: p.hint,
  };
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
  const parts: string[] = [];
  if (sel.ruined === true) {
    parts.push("Destroyed");
  } else {
    if (def.solid && stats.hp > 0) {
      parts.push(`HP ${Math.round(sel.hp)}/${stats.hp}`);
    }
    if (stats.charges !== undefined && stats.charges > 0) {
      parts.push(`Uses ${sel.charges ?? stats.charges}/${stats.charges}`);
    }
    if (stats.rangeWu !== undefined && stats.damage !== undefined) {
      const dps = stats.damage / ((stats.cooldownMs ?? 700) / 1000);
      const pierce = (stats.pierce ?? 1) > 1 ? ` · hits ${stats.pierce}` : "";
      parts.push(`${stats.damage} dmg · ${dps.toFixed(0)} dps${pierce}`);
    }
  }
  return {
    title: `${def.label} · L${sel.level}`,
    detail: parts.join("  ·  "),
    refund: sandbox ? 0 : ctl.sellRefund(),
    hpRatio:
      sel.ruined !== true && def.solid && stats.hp > 0
        ? Math.max(0, Math.min(1, sel.hp / stats.hp))
        : null,
    moving: ctl.movingUid !== null,
    rebuildCost: ctl.rebuildCost(),
    upgrade: upgradeView(ctl.upgradeQuote()),
  };
}

function upgradeView(
  q: StructureUpgradeQuote | null,
): NonNullable<FortifyUiView["card"]>["upgrade"] {
  return q ? { cost: q.cost, toLevel: q.toLevel, locked: q.blocked } : null;
}
