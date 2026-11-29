import type {
  StructureDef,
  StructureLevelStats,
  StructuresConfig,
  StructureTypeId,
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
  /** Average enemies one keg blast catches. */
  kegTargets: number;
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
  /** Palisades the policy builds at most (about one row of the field). */
  maxPalisades: number;
};

export const DEFAULT_STRUCTURE_MODEL: StructurePowerModel = {
  turretUptime: 0.4,
  trapHitShare: 0.35,
  pierceHitShare: 0.3,
  kegTargets: 2.5,
  tarSlowGain: 0.3,
  tarMaxGain: 0.4,
  palisadeWallShare: 0.25,
  maxKillShare: 0.5,
  trapChargeUse: 0.5,
  maxPalisades: 9,
};

export type StructureBoost = {
  /** Kill damage the structures deal over the night. */
  damage: number;
  /** Extra wall HP the palisades buy. */
  wallHp: number;
};

export const NO_STRUCTURE_BOOST: StructureBoost = { damage: 0, wallHp: 0 };

function stats(def: StructureDef, level: number): StructureLevelStats {
  return def.levels[Math.min(def.levels.length, Math.max(1, level)) - 1]!;
}

/** Night-average structure power for the structures and the night they face. */
export function structureBoost(
  cfg: StructuresConfig,
  items: readonly SimStructure[],
  night: NightDifficulty,
  model: StructurePowerModel = DEFAULT_STRUCTURE_MODEL,
): StructureBoost {
  if (items.length === 0) return NO_STRUCTURE_BOOST;
  const fightSec = Math.max(1, night.spawnSpanSec + 45);
  let turret = 0;
  let trap = 0;
  let kegs = 0;
  let wallHp = 0;
  let tar = 0;
  for (const s of items) {
    const def = cfg.types[s.typeId];
    const st = stats(def, s.level);
    switch (s.typeId) {
      case "palisade":
        wallHp += st.hp * model.palisadeWallShare;
        break;
      case "arrow_turret":
      case "ballista": {
        const per =
          ((st.damage ?? 0) * 1000) / Math.max(1, st.cooldownMs ?? 1000);
        const pierce = 1 + ((st.pierce ?? 1) - 1) * model.pierceHitShare;
        turret += per * pierce * fightSec * model.turretUptime;
        // Turret HP is wall-like too: a breached turret soaks hits.
        wallHp += st.hp * model.palisadeWallShare * 0.5;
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
        kegs += (st.damage ?? 0) * model.kegTargets;
        wallHp += st.hp * model.palisadeWallShare * 0.5;
        break;
    }
  }
  const tarGain = Math.min(model.tarMaxGain, tar * model.tarSlowGain);
  const raw = (turret + trap) * (1 + tarGain) + kegs;
  const cap = night.totalHp * model.maxKillShare;
  return { damage: Math.min(raw, cap), wallHp };
}

/** Structure cap for a Yard level (1..3). */
export function simStructureCap(cfg: StructuresConfig, yard: number): number {
  const i =
    Math.min(cfg.maxStructuresByYardLevel.length, Math.max(1, yard)) - 1;
  return cfg.maxStructuresByYardLevel[i] ?? 0;
}

/** Highest tier a Yard level unlocks. */
export function simTierCap(cfg: StructuresConfig, yard: number): number {
  const i = Math.min(cfg.tierByYardLevel.length, Math.max(1, yard)) - 1;
  return cfg.tierByYardLevel[i] ?? 1;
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
  const full = state.items.length >= simStructureCap(cfg, state.yard);
  const tier = simTierCap(cfg, state.yard);
  if (!full) {
    for (const [id, def] of Object.entries(cfg.types) as [
      StructureTypeId,
      StructureDef,
    ][]) {
      if (def.yardLevel > state.yard) continue;
      const have = state.items.filter((s) => s.typeId === id).length;
      const cap = id === "palisade" ? model.maxPalisades : def.maxPerLayout;
      if (cap > 0 && have >= cap) continue;
      out.push({ kind: "build", typeId: id, cost: def.levels[0]!.cost });
    }
  }
  state.items.forEach((s, index) => {
    const def = cfg.types[s.typeId];
    if (s.level >= Math.min(tier, def.levels.length)) return;
    out.push({
      kind: "upgrade",
      typeId: s.typeId,
      index,
      cost: def.levels[s.level]!.cost,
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

/** Gold put into one structure (build + upgrades up to its level). */
export function simInvested(cfg: StructuresConfig, s: SimStructure): number {
  const levels = cfg.types[s.typeId].levels;
  let sum = 0;
  for (let i = 0; i < Math.min(s.level, levels.length); i++) {
    sum += levels[i]!.cost;
  }
  return sum;
}

/**
 * Gold the repair desk takes after a night: solid structures lose
 * `structureWinWearPct` of their HP (priced per HP); traps spend
 * `trapChargeUse` of their charges (priced as a share of what they cost).
 */
export function nightRepairGold(
  cfg: StructuresConfig,
  items: readonly SimStructure[],
  model: StructurePowerModel = DEFAULT_STRUCTURE_MODEL,
): number {
  let gold = 0;
  for (const s of items) {
    const def = cfg.types[s.typeId];
    const st = stats(def, s.level);
    if (def.solid && s.typeId !== "powder_keg") {
      gold += st.hp * (cfg.structureWinWearPct / 100) * cfg.repairGoldPerHp;
    } else if (s.typeId === "powder_keg") {
      gold += (def.levels[0]!.cost * (def.rebuyPct ?? 100)) / 100;
    } else if ((st.charges ?? 0) > 0) {
      gold +=
        simInvested(cfg, s) * (cfg.repairChargePct / 100) * model.trapChargeUse;
    }
  }
  return Math.round(gold);
}
