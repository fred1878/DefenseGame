import {
  maxAllowedLevelForType,
  maxTier,
  structureCap,
} from "../../structures/placement";
import {
  structureRebuildCost,
  structureRepairCost,
} from "../../structures/structureEconomy";
import {
  levelStats,
  type StructureDef,
  type StructuresConfig,
  type StructureTypeId,
} from "../../structures/structureTypes";
import type { NightDifficulty } from "./simData";

/**
 * Structure power for the economy sim (P11).
 *
 * Structures are a gold sink that adds kill damage and wall time. The sim has
 * no tiles, so a fortified base is a list of `{ typeId, level }` and every
 * term below is an average over a night, from the same numbers the game uses
 * (`structures.json`). Endless and Wave Planner are debug modes and are not
 * modelled.
 */
export type SimStructure = { typeId: StructureTypeId; level: number };

export type FortState = {
  /** Yard level (0 = not built). */
  yard: number;
  items: SimStructure[];
};

export type StructurePowerModel = {
  /** Share of a night a turret has a target in range (plan: ~40%). */
  turretUptime: number;
  /** Share of a night's enemies that cross a given trap tile. */
  trapHitShare: number;
  /** Extra enemies a ballista bolt hits beyond the first, per pierce slot. */
  pierceHitShare: number;
  /** Average enemies one keg or catapult blast catches. */
  blastTargets: number;
  /** Tar pit slow raises turret and trap damage by slowPct × this per pit. */
  tarSlowGain: number;
  /** Largest uplift tar pits can give. */
  tarMaxGain: number;
  /** Share of a palisade's HP that counts as extra wall HP (breach delay). */
  palisadeWallShare: number;
  /** Structures never kill more than this share of the night's enemy HP. */
  maxKillShare: number;
  /** Share of each trap's charges used up in a night (drives repair gold). */
  trapChargeUse: number;
  /**
   * Share of the standing base (kegs aside) destroyed during a night, rebuilt
   * at the game's ruin price (`ruinRebuildPct`). Not yet fitted: real-fight
   * replays with structure saves would measure it.
   */
  ruinShare: number;
  /** Palisades the policy builds at most (about one row of the field). */
  maxPalisades: number;
};

export const DEFAULT_STRUCTURE_MODEL: StructurePowerModel = {
  turretUptime: 0.4,
  trapHitShare: 0.35,
  pierceHitShare: 0.3,
  blastTargets: 2.5,
  tarSlowGain: 0.3,
  tarMaxGain: 0.4,
  palisadeWallShare: 0.25,
  maxKillShare: 0.5,
  trapChargeUse: 0.5,
  ruinShare: 0.1,
  maxPalisades: 9,
};

export type StructureBoost = {
  /** Kill damage the structures deal over the night. */
  damage: number;
  /** Extra wall HP the palisades buy. */
  wallHp: number;
};

export const NO_STRUCTURE_BOOST: StructureBoost = { damage: 0, wallHp: 0 };

/** Night-average structure power for the structures and the night they face. */
export function structureBoost(
  cfg: StructuresConfig,
  items: readonly SimStructure[],
  night: NightDifficulty,
  model: StructurePowerModel = DEFAULT_STRUCTURE_MODEL,
): StructureBoost {
  if (items.length === 0) return NO_STRUCTURE_BOOST;
  const fightSec = Math.max(1, night.spawnSpanSec + 45);
  // A share `ruinShare` of the solid base falls during the night, so on
  // average a solid gives its power for all but half of that share. Traps and
  // pits are not breach targets and do not become ruins; a keg is priced as a
  // spent keg, not as a ruin.
  const survive = Math.max(0, 1 - model.ruinShare / 2);
  let turret = 0;
  let trap = 0;
  let kegs = 0;
  let wallHp = 0;
  let tar = 0;
  for (const s of items) {
    const def = cfg.types[s.typeId];
    const st = levelStats(def, s.level);
    switch (s.typeId) {
      case "palisade":
      case "wall":
        wallHp += st.hp * model.palisadeWallShare * survive;
        break;
      case "arrow_turret":
      case "ballista":
      case "catapult": {
        const per =
          ((st.damage ?? 0) * 1000) / Math.max(1, st.cooldownMs ?? 1000);
        // A bolt hits one enemy plus its pierce slots; a stone bursts.
        const hits =
          s.typeId === "catapult"
            ? model.blastTargets
            : 1 + ((st.pierce ?? 1) - 1) * model.pierceHitShare;
        turret += per * hits * fightSec * model.turretUptime * survive;
        // Turret HP is wall-like too: a breached turret soaks hits.
        wallHp += st.hp * model.palisadeWallShare * 0.5 * survive;
        break;
      }
      case "spike_trap": {
        const hits = Math.min(
          st.charges ?? 0,
          night.enemyCount * model.trapHitShare,
        );
        trap += hits * (st.damage ?? 0);
        break;
      }
      case "tar_pit":
        tar += (st.slowPct ?? 0) / 100;
        break;
      case "powder_keg":
        kegs += (st.damage ?? 0) * model.blastTargets;
        wallHp += st.hp * model.palisadeWallShare * 0.5 * survive;
        break;
    }
  }
  const tarGain = Math.min(model.tarMaxGain, tar * model.tarSlowGain);
  const raw = (turret + trap) * (1 + tarGain) + kegs;
  const cap = night.totalHp * model.maxKillShare;
  return { damage: Math.min(raw, cap), wallHp };
}

export type FortifyBuy = {
  kind: "build" | "upgrade";
  typeId: StructureTypeId;
  /** Index into the items array for an upgrade. */
  index?: number;
  cost: number;
};

/** Everything the policy could buy now under the Yard's caps (any affordability). */
export function fortifyCandidates(
  cfg: StructuresConfig,
  state: FortState,
  model: StructurePowerModel = DEFAULT_STRUCTURE_MODEL,
): FortifyBuy[] {
  if (state.yard < 1) return [];
  const out: FortifyBuy[] = [];
  // The game's own caps (src/structures/placement.ts), so the sim cannot drift.
  const rules = { yardLevel: state.yard, sandbox: false };
  const full = state.items.length >= structureCap(cfg, rules);
  const tier = maxTier(cfg, rules);
  if (!full) {
    for (const [id, def] of Object.entries(cfg.types) as [
      StructureTypeId,
      StructureDef,
    ][]) {
      if (def.yardLevel > state.yard) continue;
      const have = state.items.filter((s) => s.typeId === id).length;
      const cap = id === "palisade" ? model.maxPalisades : def.maxPerLayout;
      if (cap > 0 && have >= cap) continue;
      out.push({ kind: "build", typeId: id, cost: levelStats(def, 1).cost });
    }
  }
  state.items.forEach((s, index) => {
    const def = cfg.types[s.typeId];
    const toLevel = s.level + 1;
    if (toLevel > Math.min(tier, def.levels.length)) return;
    if (toLevel > maxAllowedLevelForType(cfg, s.typeId, rules)) return;
    out.push({
      kind: "upgrade",
      typeId: s.typeId,
      index,
      cost: levelStats(def, s.level + 1).cost,
    });
  });
  return out;
}

/** Apply a purchase to a fortified base (pure). */
export function applyFortifyBuy(state: FortState, buy: FortifyBuy): FortState {
  if (buy.kind === "build") {
    return {
      ...state,
      items: [...state.items, { typeId: buy.typeId, level: 1 }],
    };
  }
  return {
    ...state,
    items: state.items.map((s, i) =>
      i === buy.index ? { ...s, level: s.level + 1 } : s,
    ),
  };
}

/**
 * Gold the repair desk takes after a night, priced by the game's own rules
 * (`structureEconomy.ts`): solid structures come back worn by
 * `structureWinWearPct` of their HP, traps with `trapChargeUse` of their
 * charges spent, and a keg is consumed and rebought (`rebuyPct` of the gold
 * invested in it). A `ruinShare` of the solid base is destroyed and rebuilt
 * at the ruin price, the same bill "Repair all" charges. A trap is never a
 * ruin, so it owes no rebuild.
 */
export function nightRepairGold(
  cfg: StructuresConfig,
  items: readonly SimStructure[],
  model: StructurePowerModel = DEFAULT_STRUCTURE_MODEL,
): number {
  let gold = 0;
  for (const s of items) {
    const def = cfg.types[s.typeId];
    const st = levelStats(def, s.level);
    if (s.typeId === "powder_keg") {
      gold += structureRebuildCost(cfg, s);
      continue;
    }
    // The tar pit's won-night charge wear is an upkeep the sim must price too.
    const chargeUse = Math.max(
      model.trapChargeUse,
      (def.wonNightChargeWearPct ?? 0) / 100,
    );
    const worn = {
      uid: "sim",
      typeId: s.typeId,
      tileX: 0,
      tileY: 0,
      level: s.level,
      hp: def.solid
        ? Math.max(
            1,
            st.hp - Math.ceil((st.hp * cfg.structureWinWearPct) / 100),
          )
        : 0,
      ...(st.charges === undefined
        ? {}
        : { charges: Math.round(st.charges * (1 - chargeUse)) }),
    };
    // Each structure's bill is whole gold, like Repair all (`repairAllFullCost`).
    gold += structureRepairCost(cfg, worn);
    // Ruins: only a solid can be breached and become one. A trap is never a
    // breach target and stays alive, so it owes no rebuild. A keg is spent and
    // re-bought above, so it is not counted twice.
    if (def.solid && model.ruinShare > 0) {
      gold += Math.ceil(model.ruinShare * structureRebuildCost(cfg, s) - 1e-9);
    }
  }
  return Math.max(0, gold);
}
