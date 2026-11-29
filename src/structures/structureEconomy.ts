import type { EconomyPolicy } from "../core/economyPolicy";
import { hasEnoughGold, spendGold } from "../core/economyPolicy";
import type { SaveGame } from "../core/save/saveTypes";
import {
  maxTier,
  type PlacementRules,
  placementErrorText,
  structureCap,
  validatePlacement,
} from "./placement";
import type {
  PlacedStructure,
  StructureTypeId,
  StructuresConfig,
} from "./structureTypes";

/** `buildings.json` id of Gravewright's Yard. */
export const YARD_BUILDING_ID = "yard";

export type StructureEconomyResult =
  | { ok: true; save: SaveGame; message: string; uid?: string }
  | { ok: false; save: SaveGame; message: string };

/** Yard level in the save (0 = not built). */
export function yardLevel(save: SaveGame): number {
  return Math.max(0, Math.floor(save.buildings[YARD_BUILDING_ID] ?? 0));
}

/** Placement rules for the persistent base layout (never the sandbox). */
export function baseRules(save: SaveGame): PlacementRules {
  return { yardLevel: Math.max(1, yardLevel(save)), sandbox: false };
}

/** Whether Fortify is available: the Yard is built. */
export function isFortifyOpen(save: SaveGame): boolean {
  return yardLevel(save) >= 1;
}

/** Gold to build a fresh level-1 structure of this type. */
export function structureBuildCost(
  cfg: StructuresConfig,
  typeId: StructureTypeId,
): number {
  return cfg.types[typeId].levels[0]?.cost ?? 0;
}

/** Total gold put into a structure (build + upgrades up to its level). */
export function structureInvestedGold(
  cfg: StructuresConfig,
  s: Pick<PlacedStructure, "typeId" | "level">,
): number {
  const levels = cfg.types[s.typeId].levels;
  let sum = 0;
  for (let i = 0; i < Math.min(s.level, levels.length); i++) {
    sum += levels[i]?.cost ?? 0;
  }
  return sum;
}

/** Gold returned when a structure is sold (ruins are worth nothing). */
export function structureSellRefund(
  cfg: StructuresConfig,
  s: Pick<PlacedStructure, "typeId" | "level" | "ruined">,
): number {
  if (s.ruined === true) return 0;
  return Math.floor((structureInvestedGold(cfg, s) * cfg.refundPct) / 100);
}

/** First unused `s<N>` uid in the layout. */
export function nextStructureUid(existing: readonly { uid: string }[]): string {
  let max = 0;
  for (const s of existing) {
    const n = /^s(\d+)$/.exec(s.uid);
    if (n) max = Math.max(max, Number(n[1]));
  }
  return `s${max + 1}`;
}

function fail(save: SaveGame, message: string): StructureEconomyResult {
  return { ok: false, save, message };
}

function withStructures(
  save: SaveGame,
  structures: PlacedStructure[],
): SaveGame {
  return { ...save, defense: { ...save.defense, structures } };
}

/** Build a new level-1 structure on the base layout. */
export function placeStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  typeId: StructureTypeId,
  tileX: number,
  tileY: number,
  policy?: EconomyPolicy,
): StructureEconomyResult {
  if (!isFortifyOpen(save)) return fail(save, "Build the Yard first");
  const error = validatePlacement(
    cfg,
    baseRules(save),
    save.defense.structures,
    { typeId, tileX, tileY, level: 1 },
  );
  if (error) return fail(save, placementErrorText(error));
  const cost = structureBuildCost(cfg, typeId);
  if (!hasEnoughGold(save, cost, policy)) {
    return fail(save, `Need ${cost}g (have ${save.gold}g)`);
  }
  const level = cfg.types[typeId].levels[0];
  const uid = nextStructureUid(save.defense.structures);
  const placed: PlacedStructure = {
    uid,
    typeId,
    tileX,
    tileY,
    level: 1,
    hp: level?.hp ?? 0,
    ...(level?.charges === undefined ? {} : { charges: level.charges }),
  };
  const next = withStructures(save, [...save.defense.structures, placed]);
  return {
    ok: true,
    save: { ...next, gold: spendGold(save.gold, cost, policy) },
    message: `${cfg.types[typeId].label} built`,
    uid,
  };
}

/** Sell a structure for `refundPct` of what was invested in it. */
export function sellStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  uid: string,
): StructureEconomyResult {
  const target = save.defense.structures.find((s) => s.uid === uid);
  if (!target) return fail(save, "Nothing there");
  const refund = structureSellRefund(cfg, target);
  const next = withStructures(
    save,
    save.defense.structures.filter((s) => s.uid !== uid),
  );
  return {
    ok: true,
    save: { ...next, gold: save.gold + refund },
    message: refund > 0 ? `Sold for ${refund}g` : "Cleared",
  };
}

/** Move a structure to a new top-left tile (free, keeps its HP and level). */
export function moveStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  uid: string,
  tileX: number,
  tileY: number,
): StructureEconomyResult {
  const target = save.defense.structures.find((s) => s.uid === uid);
  if (!target) return fail(save, "Nothing there");
  const others = save.defense.structures.filter((s) => s.uid !== uid);
  const error = validatePlacement(cfg, baseRules(save), others, {
    typeId: target.typeId,
    tileX,
    tileY,
    level: Math.min(target.level, maxTier(cfg, baseRules(save))),
  });
  if (error) return fail(save, placementErrorText(error));
  const moved = save.defense.structures.map((s) =>
    s.uid === uid ? { ...s, tileX, tileY } : s,
  );
  return { ok: true, save: withStructures(save, moved), message: "Moved" };
}

/** How many more structures the base layout can take. */
export function structureSlotsLeft(
  cfg: StructuresConfig,
  save: SaveGame,
): number {
  return Math.max(
    0,
    structureCap(cfg, baseRules(save)) - save.defense.structures.length,
  );
}

/** Gold to rebuild a ruin: `ruinRebuildPct` of what was invested (a consumed keg: `rebuyPct`). */
export function structureRebuildCost(
  cfg: StructuresConfig,
  s: Pick<PlacedStructure, "typeId" | "level">,
): number {
  const def = cfg.types[s.typeId];
  const pct = def.rebuyPct ?? cfg.ruinRebuildPct;
  return Math.ceil((structureInvestedGold(cfg, s) * pct) / 100);
}

/** Gold to bring one standing structure back to full HP and charges (ruins: 0, see rebuild). */
export function structureRepairCost(
  cfg: StructuresConfig,
  s: PlacedStructure,
): number {
  if (s.ruined === true) return 0;
  const def = cfg.types[s.typeId];
  const stats = def.levels[Math.min(def.levels.length, s.level) - 1];
  if (!stats) return 0;
  let gold = 0;
  if (def.solid && stats.hp > 0) {
    gold += Math.max(0, stats.hp - s.hp) * cfg.repairGoldPerHp;
  }
  if (stats.charges !== undefined && stats.charges > 0) {
    const missing = Math.max(0, stats.charges - (s.charges ?? stats.charges));
    gold +=
      (missing / stats.charges) *
      ((structureInvestedGold(cfg, s) * cfg.repairChargePct) / 100);
  }
  return Math.max(0, Math.ceil(gold - 1e-9));
}

/** Total gold of "Repair all" over the whole base layout. */
export function repairAllCost(
  cfg: StructuresConfig,
  structures: readonly PlacedStructure[],
): number {
  return structures.reduce((sum, s) => sum + structureRepairCost(cfg, s), 0);
}

/** Pay for and apply full repair of every standing structure. */
export function repairAllStructures(
  cfg: StructuresConfig,
  save: SaveGame,
  policy?: EconomyPolicy,
): StructureEconomyResult {
  const cost = repairAllCost(cfg, save.defense.structures);
  if (cost <= 0) return fail(save, "Nothing to repair");
  if (!hasEnoughGold(save, cost, policy)) {
    return fail(save, `Need ${cost}g (have ${save.gold}g)`);
  }
  const structures = save.defense.structures.map((s) => {
    if (s.ruined === true) return s;
    const def = cfg.types[s.typeId];
    const stats = def.levels[Math.min(def.levels.length, s.level) - 1];
    if (!stats) return s;
    const next: PlacedStructure = { ...s, hp: stats.hp };
    if (stats.charges !== undefined) next.charges = stats.charges;
    return next;
  });
  return {
    ok: true,
    save: {
      ...withStructures(save, structures),
      gold: spendGold(save.gold, cost, policy),
    },
    message: `Repaired for ${cost}g`,
  };
}

/** Rebuild a ruin in place at full HP and charges. */
export function rebuildStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  uid: string,
  policy?: EconomyPolicy,
): StructureEconomyResult {
  const target = save.defense.structures.find((s) => s.uid === uid);
  if (!target) return fail(save, "Nothing there");
  if (target.ruined !== true) return fail(save, "Not a ruin");
  const cost = structureRebuildCost(cfg, target);
  if (!hasEnoughGold(save, cost, policy)) {
    return fail(save, `Need ${cost}g (have ${save.gold}g)`);
  }
  const def = cfg.types[target.typeId];
  const stats = def.levels[Math.min(def.levels.length, target.level) - 1];
  const { ruined: _ruined, ...rest } = target;
  const rebuilt: PlacedStructure = { ...rest, hp: stats?.hp ?? 0 };
  if (stats?.charges !== undefined) rebuilt.charges = stats.charges;
  const structures = save.defense.structures.map((s) =>
    s.uid === uid ? rebuilt : s,
  );
  return {
    ok: true,
    save: {
      ...withStructures(save, structures),
      gold: spendGold(save.gold, cost, policy),
    },
    message: `${def.label} rebuilt for ${cost}g`,
  };
}

/** Yard level that first allows structures of tier `tier`, or null when none does. */
export function yardLevelForTier(
  cfg: StructuresConfig,
  tier: number,
): number | null {
  const i = cfg.tierByYardLevel.findIndex((t) => t >= tier);
  return i < 0 ? null : i + 1;
}

/** What upgrading a structure to its next tier would take (null: nothing to upgrade). */
export type StructureUpgradeQuote = {
  cost: number;
  toLevel: number;
  /** Why it cannot be bought right now (Yard too low); null when allowed. */
  blocked: string | null;
};

export function structureUpgradeQuote(
  cfg: StructuresConfig,
  save: SaveGame,
  s: Pick<PlacedStructure, "typeId" | "level" | "ruined">,
): StructureUpgradeQuote | null {
  if (s.ruined === true) return null;
  const levels = cfg.types[s.typeId].levels;
  const next = levels[s.level];
  if (!next) return null;
  const toLevel = s.level + 1;
  const need = yardLevelForTier(cfg, toLevel);
  const blocked =
    toLevel > maxTier(cfg, baseRules(save))
      ? `Needs Yard L${need ?? "?"}`
      : null;
  return { cost: next.cost, toLevel, blocked };
}

/**
 * Buy the next tier of a standing structure. HP and charges keep their
 * fraction (an upgrade is not a free repair); both only ever go up.
 */
export function upgradeStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  uid: string,
  policy?: EconomyPolicy,
): StructureEconomyResult {
  const target = save.defense.structures.find((s) => s.uid === uid);
  if (!target) return fail(save, "Nothing there");
  if (target.ruined === true) return fail(save, "Rebuild it first");
  const quote = structureUpgradeQuote(cfg, save, target);
  if (!quote) return fail(save, "Already at the top tier");
  if (quote.blocked) return fail(save, quote.blocked);
  if (!hasEnoughGold(save, quote.cost, policy)) {
    return fail(save, `Need ${quote.cost}g (have ${save.gold}g)`);
  }
  const levels = cfg.types[target.typeId].levels;
  const from = levels[target.level - 1];
  const to = levels[quote.toLevel - 1];
  const upgraded: PlacedStructure = { ...target, level: quote.toLevel };
  if (from && to) {
    if (to.hp > 0) {
      const frac = from.hp > 0 ? Math.min(1, target.hp / from.hp) : 1;
      upgraded.hp = Math.max(target.hp, Math.round(to.hp * frac));
    }
    if (to.charges !== undefined) {
      const cur = target.charges ?? from.charges ?? to.charges;
      const frac = from.charges ? Math.min(1, cur / from.charges) : 1;
      upgraded.charges = Math.max(cur, Math.round(to.charges * frac));
    }
  }
  const structures = save.defense.structures.map((s) =>
    s.uid === uid ? upgraded : s,
  );
  return {
    ok: true,
    save: {
      ...withStructures(save, structures),
      gold: spendGold(save.gold, quote.cost, policy),
    },
    message: `${cfg.types[target.typeId].label} upgraded to L${quote.toLevel}`,
  };
}
