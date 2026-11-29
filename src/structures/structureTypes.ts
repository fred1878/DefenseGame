/** Structure ids that can be placed on the night field (`structures.json -> types`). */
export const STRUCTURE_TYPE_IDS = [
  "palisade",
  "spike_trap",
  "tar_pit",
  "powder_keg",
  "arrow_turret",
  "ballista",
] as const;
export type StructureTypeId = (typeof STRUCTURE_TYPE_IDS)[number];

export function isStructureTypeId(value: unknown): value is StructureTypeId {
  return (
    typeof value === "string" &&
    (STRUCTURE_TYPE_IDS as readonly string[]).includes(value)
  );
}

/** One level row of a structure type; optional stats are type specific. */
export type StructureLevelStats = {
  /** Durability. Required (> 0) for solid structures; 0 for non-solid traps. */
  hp: number;
  /** Gold: level 1 = build price, level 2/3 = upgrade increment. */
  cost: number;
  /** Damage per trigger / shot / blast. */
  damage?: number | undefined;
  /** Per-target (trap) or per-shot (turret) cooldown. */
  cooldownMs?: number | undefined;
  /** Trap uses before it is spent (repaired in Fortify). */
  charges?: number | undefined;
  /** Turret range (world units). */
  rangeWu?: number | undefined;
  /** Ballista minimum range (world units). */
  minRangeWu?: number | undefined;
  /** Enemies a ballista bolt passes through. */
  pierce?: number | undefined;
  /** Tar pit slow strength (percent). */
  slowPct?: number | undefined;
  /** Tar pit slow duration (ms, refreshed while inside). */
  slowMs?: number | undefined;
  /** Keg blast radius (world units). */
  radiusWu?: number | undefined;
  /** Keg proximity trigger (world units). */
  triggerWu?: number | undefined;
};

export type StructureDef = {
  label: string;
  /** Footprint in 64 px field tiles. */
  w: number;
  h: number;
  /** Solid structures block movement and can be breached by enemies. */
  solid: boolean;
  /** Yard level that unlocks the type. */
  yardLevel: number;
  /** Max of this type per layout (0 = no per-type cap). */
  maxPerLayout: number;
  levels: StructureLevelStats[];
  /** Powder keg: hero hit multiplier on detonation. */
  heroDetonateMul?: number | undefined;
  /** Consumed on use; rebuy costs this percent of the base price. */
  rebuyPct?: number | undefined;
};

export type BreachConfig = {
  /** Fallback `breachDetourCells` for enemies without the field. */
  defaultDetourCells: number;
  /** Multiplies every enemy's detour threshold (one-number playtest knob). */
  detourScale: number;
  /** HP the per-enemy threshold is defined against (palisade L1). */
  referenceHp: number;
  fixedCells: number;
  /** Nav cells a straight crossing of one structure touches. */
  cellsAcross: number;
  /** Commit-hysteresis: switch target only when the alternative costs less than this ratio. */
  hysteresis: number;
  /** Sunk-cost multiplier while the enemy is mid-swing on its target. */
  committedDiscount: number;
  maxDetourCells: number;
  /** Default multiplier on `combat.wall.damage` against structures. */
  structureDmgMul: number;
  /** Enemy hardly moving for this long next to a structure bashes it anyway (physics-stuck fallback). */
  stallBreachMs: number;
};

export type StructuresConfig = {
  buildRowMin: number;
  buildRowMax: number;
  /** Widened band at Yard level 3. */
  buildRowMinYard3: number;
  buildRowMaxYard3: number;
  heroClearingColMin: number;
  heroClearingColMax: number;
  heroClearingRowMin: number;
  heroClearingRowMax: number;
  refundPct: number;
  ruinRebuildPct: number;
  repairGoldPerHp: number;
  repairGoldPerCharge: number;
  structureWinWearPct: number;
  /** Night the Yard becomes buildable. */
  yardUnlockNight: number;
  /** Structure cap by Yard level 1..3. */
  maxStructuresByYardLevel: number[];
  /** Highest tier unlocked by Yard level 1..3. */
  tierByYardLevel: number[];
  maxSavedLayouts: number;
  layoutNameMaxLen: number;
  sandboxMaxStructures: number;
  breach: BreachConfig;
  types: Record<StructureTypeId, StructureDef>;
};

/** A structure placed in the saved base layout. */
export type PlacedStructure = {
  uid: string;
  typeId: StructureTypeId;
  /** Top-left tile of the footprint. */
  tileX: number;
  tileY: number;
  /** 1..3 */
  level: number;
  hp: number;
  /** Trap/keg uses left; undefined for structures without charges. */
  charges?: number | undefined;
  /** Destroyed last night: shown as a ruin, rebuildable for `ruinRebuildPct` of the base cost. */
  ruined?: boolean | undefined;
};

export type LayoutStructure = {
  typeId: StructureTypeId;
  tileX: number;
  tileY: number;
  level: number;
};

export type SavedLayout = {
  id: string;
  name: string;
  structures: LayoutStructure[];
};

export type SaveDefense = {
  structures: PlacedStructure[];
  layouts: SavedLayout[];
};

/** Which layout an Endless / Wave Planner run starts with (debug modes). */
export type DefenseLayoutRef = { kind: "base" } | { kind: "saved"; id: string };
