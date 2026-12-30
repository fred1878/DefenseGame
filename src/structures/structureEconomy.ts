import type { EconomyPolicy } from "../core/economyPolicy";
import { hasEnoughGold, spendGold } from "../core/economyPolicy";
import type { SaveGame } from "../core/save/saveTypes";
import {
  buildBandBonus,
  structureCapBonus,
  trapChargeRepairDiscountPct,
} from "../systems/materialCaps";
import { yardDiscountedCost } from "../systems/permanents";
import {
  attachedSpikeUids,
  canMountSpike,
  pickSpikeAnchor,
} from "./spikeMount";
import {
  maxAllowedLevelForType,
  maxTier,
  yardLevelForStructureTier,
  type PlacementError,
  type PlacementRules,
  placementErrorText,
  structureCap,
  validatePlacement,
} from "./placement";
import {
  freshStats,
  levelStats,
  nextPrefixedId,
  type PlacedStructure,
  type StructureTypeId,
  type StructuresConfig,
} from "./structureTypes";

/** `buildings.json` id of Gravewright's Yard. */
export const YARD_BUILDING_ID = "yard";

export type StructureEconomyResult =
  | { ok: true; save: SaveGame; message: string; uid?: string }
  | { ok: false; save: SaveGame; message: string };

type PlaceStructureResult =
  | { ok: true; save: SaveGame; message: string; uid: string }
  | { ok: false; save: SaveGame; message: string };

/** Yard level in the save (0 = not built). */
export function yardLevel(save: SaveGame): number {
  return Math.max(0, Math.floor(save.buildings[YARD_BUILDING_ID] ?? 0));
}

/** Placement rules for the persistent base layout (never the sandbox). */
export function baseRules(save: SaveGame): PlacementRules {
  return {
    yardLevel: Math.max(1, yardLevel(save)),
    sandbox: false,
    capBonus: structureCapBonus(save),
    buildBandBonus: buildBandBonus(save),
  };
}

/** Whether Fortify is available: the Yard is built. */
export function isFortifyOpen(save: SaveGame): boolean {
  return yardLevel(save) >= 1;
}

/** Gold to build a fresh level-1 structure of this type. */
export function structureBuildCost(
  cfg: StructuresConfig,
  typeId: StructureTypeId,
  save?: SaveGame,
): number {
  const cost = levelStats(cfg.types[typeId], 1).cost;
  return save ? yardDiscountedCost(save, cost) : cost;
}

/** Total gold put into a structure (build + upgrades up to its level). */
export function structureInvestedGold(
  cfg: StructuresConfig,
  s: Pick<PlacedStructure, "typeId" | "level">,
): number {
  const levels = cfg.types[s.typeId].levels;
  let sum = 0;
  for (let i = 0; i < Math.min(s.level, levels.length); i++) {
    sum += levels[i]!.cost;
  }
  return sum;
}

/**
 * How intact a structure is, 0..1: its HP share (solids) and its charge share
 * (traps, kegs), whichever is lower. Ruins are 0.
 */
export function structureCondition(
  cfg: StructuresConfig,
  s: Pick<PlacedStructure, "typeId" | "level" | "hp" | "charges" | "ruined">,
): number {
  if (s.ruined === true) return 0;
  const def = cfg.types[s.typeId];
  const stats = levelStats(def, s.level);
  let frac = 1;
  if (def.solid && stats.hp > 0) frac = Math.min(frac, s.hp / stats.hp);
  if (stats.charges !== undefined && stats.charges > 0) {
    frac = Math.min(frac, (s.charges ?? stats.charges) / stats.charges);
  }
  return Math.max(0, Math.min(1, frac));
}

/**
 * Gold returned when a structure is sold: `refundPct` of what was invested,
 * scaled by its condition, so a battered wall or a spent trap is worth less
 * (selling and rebuilding is never a cheap repair). Ruins are worth nothing.
 */
export function structureSellRefund(
  cfg: StructuresConfig,
  s: Pick<PlacedStructure, "typeId" | "level" | "hp" | "charges" | "ruined">,
): number {
  if (s.ruined === true) return 0;
  return Math.floor(
    (structureInvestedGold(cfg, s) *
      cfg.refundPct *
      structureCondition(cfg, s)) /
      100 +
      1e-9,
  );
}

/** First unused `s<N>` uid in the layout. */
export function nextStructureUid(existing: readonly { uid: string }[]): string {
  return nextPrefixedId(
    "s",
    existing.map((s) => s.uid),
  );
}

function fail(
  save: SaveGame,
  message: string,
): { ok: false; save: SaveGame; message: string } {
  return { ok: false, save, message };
}

function withStructures(
  save: SaveGame,
  structures: PlacedStructure[],
): SaveGame {
  return { ...save, defense: { ...save.defense, structures } };
}

/** Build a new level-1 structure (base layout rules unless `rules` says sandbox). */
export function placeStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  typeId: StructureTypeId,
  tileX: number,
  tileY: number,
  policy?: EconomyPolicy,
  rules: PlacementRules = baseRules(save),
): PlaceStructureResult {
  if (!rules.sandbox && !isFortifyOpen(save)) {
    return fail(save, "Build the Yard first");
  }
  const error = validatePlacement(cfg, rules, save.defense.structures, {
    typeId,
    tileX,
    tileY,
    level: 1,
  });
  if (error) return fail(save, placementErrorText(error));
  const cost = structureBuildCost(cfg, typeId, save);
  if (!hasEnoughGold(save, cost, policy)) {
    return fail(save, `Need ${cost}g (have ${save.gold}g)`);
  }
  const uid = nextStructureUid(save.defense.structures);
  const placed: PlacedStructure = {
    uid,
    typeId,
    tileX,
    tileY,
    level: 1,
    ...freshStats(cfg.types[typeId], 1),
  };
  if (typeId === "spike_trap") {
    // validatePlacement already refused a spike with no wall beside it.
    placed.anchorUid = pickSpikeAnchor(
      cfg,
      save.defense.structures,
      tileX,
      tileY,
    )!;
  }
  const next = withStructures(save, [...save.defense.structures, placed]);
  return {
    ok: true,
    save: { ...next, gold: spendGold(save.gold, cost, policy) },
    message: `${cfg.types[typeId].label} built`,
    uid,
  };
}

/**
 * Sell a structure (see `structureSellRefund`). Selling a solid structure
 * also sells the spike traps mounted on it, each at its own sell refund, so
 * no spike is left without its wall.
 */
export function sellStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  uid: string,
): StructureEconomyResult {
  const all = save.defense.structures;
  const target = all.find((s) => s.uid === uid);
  if (!target) return fail(save, "Nothing there");
  const attached = new Set(attachedSpikeUids(all, uid));
  const refund =
    structureSellRefund(cfg, target) +
    all
      .filter((s) => attached.has(s.uid))
      .reduce((sum, s) => sum + structureSellRefund(cfg, s), 0);
  const next = withStructures(
    save,
    all.filter((s) => s.uid !== uid && !attached.has(s.uid)),
  );
  const sold = refund > 0 ? `Sold for ${refund}g` : "Cleared";
  const n = attached.size;
  return {
    ok: true,
    save: { ...next, gold: save.gold + refund },
    message:
      n > 0
        ? `${sold} (with ${n} mounted spike trap${n > 1 ? "s" : ""})`
        : sold,
  };
}

/** Move a structure to a new top-left tile (free, keeps its HP and level). */
export function moveStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  uid: string,
  tileX: number,
  tileY: number,
  rules: PlacementRules = baseRules(save),
): StructureEconomyResult {
  const error = moveProblem(cfg, save, uid, tileX, tileY, rules);
  if (error) return fail(save, placementErrorText(error));
  if (!save.defense.structures.some((s) => s.uid === uid)) {
    return fail(save, "Nothing there");
  }
  const all = save.defense.structures;
  const target = all.find((s) => s.uid === uid)!;
  const dx = tileX - target.tileX;
  const dy = tileY - target.tileY;
  const attached = new Set(attachedSpikeUids(all, uid));
  let moved = all.map((s) => {
    if (s.uid === uid) return { ...s, tileX, tileY };
    if (attached.has(s.uid)) {
      return { ...s, tileX: s.tileX + dx, tileY: s.tileY + dy };
    }
    return s;
  });
  if (target.typeId === "spike_trap") {
    const anchor = pickSpikeAnchor(
      cfg,
      moved.filter((s) => s.uid !== uid),
      tileX,
      tileY,
    );
    moved = moved.map((s) => {
      if (s.uid !== uid) return s;
      const { anchorUid: _old, ...rest } = s;
      // The move was validated, so the new tile touches a standing wall.
      return { ...rest, anchorUid: anchor! };
    });
  }
  return {
    ok: true,
    save: withStructures(save, moved),
    message:
      attached.size > 0
        ? `Moved with ${attached.size} mounted spike trap${attached.size > 1 ? "s" : ""}`
        : "Moved",
  };
}

/**
 * Why a structure cannot move to `(tileX, tileY)`, as player-facing text, or
 * null when it can. A solid structure takes its mounted spike traps with it,
 * so each spike's destination must be free too.
 */
export function moveProblem(
  cfg: StructuresConfig,
  save: SaveGame,
  uid: string,
  tileX: number,
  tileY: number,
  rules: PlacementRules = baseRules(save),
): PlacementError | null {
  const all = save.defense.structures;
  const target = all.find((s) => s.uid === uid);
  if (!target) return null;
  const attached = new Set(attachedSpikeUids(all, uid));
  const group = new Set([uid, ...attached]);
  const others = all.filter((s) => !group.has(s.uid));
  const error = validatePlacement(cfg, rules, others, {
    typeId: target.typeId,
    tileX,
    tileY,
    level: Math.min(
      target.level,
      maxAllowedLevelForType(cfg, target.typeId, rules),
    ),
  });
  if (error) return error;
  const dx = tileX - target.tileX;
  const dy = tileY - target.tileY;
  const landed: PlacedStructure[] = [{ ...target, tileX, tileY }];
  for (const spike of all.filter((s) => attached.has(s.uid))) {
    const problem = validatePlacement(cfg, rules, [...others, ...landed], {
      typeId: spike.typeId,
      tileX: spike.tileX + dx,
      tileY: spike.tileY + dy,
      level: spike.level,
    });
    // The spike stays mounted on the moved anchor, so only terrain and
    // overlap can refuse it; its own mounting check sees the moved anchor.
    if (problem && problem !== "needsWall") {
      return "spikeFollow";
    }
    landed.push({ ...spike, tileX: spike.tileX + dx, tileY: spike.tileY + dy });
  }
  return null;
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

/**
 * Gold to rebuild a ruin: `ruinRebuildPct` of what was invested (a consumed keg:
 * `rebuyPct`). A keg's rebuy is its charge refill, so the resin discount applies.
 */
export function structureRebuildCost(
  cfg: StructuresConfig,
  s: Pick<PlacedStructure, "typeId" | "level">,
  trapChargeDiscountPct = 0,
): number {
  const def = cfg.types[s.typeId];
  const pct = def.rebuyPct ?? cfg.ruinRebuildPct;
  const base = Math.ceil((structureInvestedGold(cfg, s) * pct) / 100);
  return def.rebuyPct === undefined
    ? base
    : discountedRepairCost(base, trapChargeDiscountPct);
}

/**
 * Gold to bring one standing structure back to full HP and charges (ruins: 0,
 * see rebuild). Never more than selling it and buying it back at the same
 * level would cost (`invested - refund`), so a repair is never the worse deal.
 */
export function structureRepairCost(
  cfg: StructuresConfig,
  s: PlacedStructure,
  discountPct = 0,
  trapChargeDiscountPct = 0,
): number {
  if (s.ruined === true) return 0;
  const def = cfg.types[s.typeId];
  const stats = levelStats(def, s.level);
  const invested = structureInvestedGold(cfg, s);
  let gold = 0;
  if (def.solid && stats.hp > 0) {
    const missing = Math.max(0, stats.hp - s.hp);
    gold += (missing / stats.hp) * ((invested * cfg.repairHpPct) / 100);
  }
  if (stats.charges !== undefined && stats.charges > 0) {
    const missing = Math.max(0, stats.charges - (s.charges ?? stats.charges));
    const chargeCost =
      (missing / stats.charges) * ((invested * cfg.repairChargePct) / 100);
    gold += discountedRepairCost(chargeCost, trapChargeDiscountPct);
  }
  const raw = Math.max(0, Math.ceil(gold - 1e-9));
  const cap = structureInvestedGold(cfg, s) - structureSellRefund(cfg, s);
  return discountedRepairCost(Math.min(raw, Math.max(0, cap)), discountPct);
}

/** Apply a repair discount percent (`night_buffs.json`) to a gold cost. */
function discountedRepairCost(cost: number, discountPct: number): number {
  if (discountPct <= 0) return cost;
  const pct = Math.min(100, discountPct);
  return Math.ceil((cost * (100 - pct)) / 100);
}

/** Total gold of "Repair all" over the whole base layout. */
export function repairAllCost(
  cfg: StructuresConfig,
  structures: readonly PlacedStructure[],
): number {
  return structures.reduce((sum, s) => sum + structureRepairCost(cfg, s), 0);
}

/**
 * Total gold "Repair all" takes: every standing structure repaired and every
 * ruin rebuilt (`ruinRebuildPct`, or `rebuyPct` for a consumed keg).
 */
export function repairAllFullCost(
  cfg: StructuresConfig,
  structures: readonly PlacedStructure[],
  discountPct = 0,
  trapChargeDiscountPct = 0,
): number {
  const total = structures.reduce(
    (sum, s) =>
      sum +
      (s.ruined === true
        ? structureRebuildCost(cfg, s, trapChargeDiscountPct)
        : structureRepairCost(cfg, s, 0, trapChargeDiscountPct)),
    0,
  );
  return discountedRepairCost(total, discountPct);
}

/** Pay for and apply full repair of every standing structure and ruin. */
export function repairAllStructures(
  cfg: StructuresConfig,
  save: SaveGame,
  policy?: EconomyPolicy,
  discountPct = 0,
): StructureEconomyResult {
  const cost = repairAllFullCost(
    cfg,
    save.defense.structures,
    discountPct,
    trapChargeRepairDiscountPct(save),
  );
  if (cost <= 0) return fail(save, "Nothing to repair");
  if (!hasEnoughGold(save, cost, policy)) {
    return fail(save, `Need ${cost}g (have ${save.gold}g)`);
  }
  const structures = save.defense.structures.map((s) => {
    const { ruined: _ruined, ...rest } = s;
    return { ...rest, ...freshStats(cfg.types[s.typeId], s.level) };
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

/**
 * Pay for and apply a full repair (HP and charges) to one standing structure,
 * leaving the rest of the layout alone. Ruins are rebuilt, not repaired.
 */
export function repairStructure(
  cfg: StructuresConfig,
  save: SaveGame,
  uid: string,
  policy?: EconomyPolicy,
  discountPct = 0,
): StructureEconomyResult {
  const target = save.defense.structures.find((s) => s.uid === uid);
  if (!target) return fail(save, "Nothing there");
  if (target.ruined === true) return fail(save, "Rebuild it instead");
  const cost = structureRepairCost(
    cfg,
    target,
    discountPct,
    trapChargeRepairDiscountPct(save),
  );
  if (cost <= 0) return fail(save, "Nothing to repair");
  if (!hasEnoughGold(save, cost, policy)) {
    return fail(save, `Need ${cost}g (have ${save.gold}g)`);
  }
  const repaired: PlacedStructure = {
    ...target,
    ...freshStats(cfg.types[target.typeId], target.level),
  };
  const structures = save.defense.structures.map((s) =>
    s.uid === uid ? repaired : s,
  );
  return {
    ok: true,
    save: {
      ...withStructures(save, structures),
      gold: spendGold(save.gold, cost, policy),
    },
    message: `${cfg.types[target.typeId].label} repaired for ${cost}g`,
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
  if (
    target.typeId === "spike_trap" &&
    !canMountSpike(cfg, save.defense.structures, target.tileX, target.tileY)
  ) {
    return fail(save, placementErrorText("needsWall"));
  }
  const cost = structureRebuildCost(
    cfg,
    target,
    trapChargeRepairDiscountPct(save),
  );
  if (!hasEnoughGold(save, cost, policy)) {
    return fail(save, `Need ${cost}g (have ${save.gold}g)`);
  }
  const def = cfg.types[target.typeId];
  const { ruined: _ruined, ...rest } = target;
  let rebuilt: PlacedStructure = {
    ...rest,
    ...freshStats(def, target.level),
  };
  if (target.typeId === "spike_trap") {
    const { anchorUid: _old, ...bare } = rebuilt;
    const anchor = pickSpikeAnchor(
      cfg,
      save.defense.structures,
      target.tileX,
      target.tileY,
    );
    // Checked above: a standing wall touches the ruin.
    rebuilt = { ...bare, anchorUid: anchor! };
  }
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
  rules: PlacementRules = baseRules(save),
): StructureUpgradeQuote | null {
  if (s.ruined === true) return null;
  const levels = cfg.types[s.typeId].levels;
  const next = levels[s.level];
  if (!next) return null;
  const toLevel = s.level + 1;
  const need = yardLevelForStructureTier(cfg, s.typeId, toLevel);
  let blocked: string | null = null;
  if (toLevel > maxTier(cfg, rules)) {
    const global = yardLevelForTier(cfg, toLevel);
    blocked = `Needs Yard L${global ?? "?"}`;
  } else if (rules.yardLevel < need) {
    blocked = `Needs Yard L${need}`;
  }
  return { cost: yardDiscountedCost(save, next.cost), toLevel, blocked };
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
  rules: PlacementRules = baseRules(save),
): StructureEconomyResult {
  const target = save.defense.structures.find((s) => s.uid === uid);
  if (!target) return fail(save, "Nothing there");
  if (target.ruined === true) return fail(save, "Rebuild it first");
  const quote = structureUpgradeQuote(cfg, save, target, rules);
  if (!quote) return fail(save, "Already at the top tier");
  if (quote.blocked) return fail(save, quote.blocked);
  if (!hasEnoughGold(save, quote.cost, policy)) {
    return fail(save, `Need ${quote.cost}g (have ${save.gold}g)`);
  }
  const def = cfg.types[target.typeId];
  const from = levelStats(def, target.level);
  const to = levelStats(def, quote.toLevel);
  const upgraded: PlacedStructure = { ...target, level: quote.toLevel };
  if (to.hp > 0) {
    const frac = from.hp > 0 ? Math.min(1, target.hp / from.hp) : 1;
    upgraded.hp = Math.max(target.hp, Math.round(to.hp * frac));
  }
  if (to.charges !== undefined) {
    const cur = target.charges ?? from.charges ?? to.charges;
    const frac = from.charges ? Math.min(1, cur / from.charges) : 1;
    upgraded.charges = Math.max(cur, Math.round(to.charges * frac));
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
