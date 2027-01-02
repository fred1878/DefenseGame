/** Structure ids that can be placed on the night field (`structures.json -> types`). */
export const STRUCTURE_TYPE_IDS = [
  "palisade",
  "wall",
  "spike_trap",
  "tar_pit",
  "powder_keg",
  "arrow_turret",
  "ballista",
  "catapult",
] as const;
export type StructureTypeId = (typeof STRUCTURE_TYPE_IDS)[number];

/** Types that fire a bolt at a target in reach: arrow turret, ballista, catapult. */
export function isTurretType(id: StructureTypeId): boolean {
  return id === "arrow_turret" || id === "ballista" || id === "catapult";
}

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
  /**
   * Yard level required for this tier (level row index + 1). When absent, the
   * global `tierByYardLevel` table applies.
   */
  yardLevel?: number | undefined;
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
  /** Enemies one ballista bolt can hit, in total (3 = the first target plus two more). */
  pierce?: number | undefined;
  /**
   * Tar pit slow strength in percent (0..100), the same unit as the gear and
   * talent `slowPct` fields (`spells.json` `slowPct` is a 0..1 fraction).
   */
  slowPct?: number | undefined;
  /** Tar pit slow duration (ms, refreshed while inside). */
  slowMs?: number | undefined;
  /** Blast radius (world units): the keg's explosion, or a catapult bolt's. */
  radiusWu?: number | undefined;
  /** Keg proximity trigger (world units). */
  triggerWu?: number | undefined;
};

export const STRUCTURE_WEAR_MATERIALS = ["stone", "wood", "metal"] as const;
export type StructureWearMaterial = (typeof STRUCTURE_WEAR_MATERIALS)[number];

/** A material's wear marks, or "tint" for darkening only. */
export const STRUCTURE_WEAR_APPEARANCES = [
  ...STRUCTURE_WEAR_MATERIALS,
  "tint",
] as const;
export type StructureWearAppearance =
  (typeof STRUCTURE_WEAR_APPEARANCES)[number];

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
  /** Consumed on use; rebuying it costs this percent of the gold invested in it (build + upgrades). */
  rebuyPct?: number | undefined;
  /**
   * Charges a won night uses up, as a percent of the type's max charges (the
   * tar pit's upkeep). Absent or 0: charges drop only through use.
   */
  wonNightChargeWearPct?: number | undefined;
  /**
   * Material whose wear marks a worn structure of this type shows: stone
   * chips and cracks, wood splinters and splits, or metal dents and scratches.
   * "tint" only darkens the structure, with no marks. Absent: stone.
   */
  wearMaterial?: StructureWearAppearance | undefined;
  /**
   * How this type breaks apart when destroyed, overriding its material's
   * `materialFeedback.<material>.destroy`. Absent: the material's style.
   */
  destroyStyle?: StructureDestroyStyle | undefined;
};

/** Debris a hit knocks off a structure: stone chips and dust, wood splinters, or metal sparks. */
export const STRUCTURE_DEBRIS_KINDS = ["chips", "splinters", "sparks"] as const;
export type StructureDebrisKind = (typeof STRUCTURE_DEBRIS_KINDS)[number];

/** Sound family of a material: stone thud, wood knock / crack, or metal clang. */
export const STRUCTURE_SOUND_FAMILIES = ["stone", "wood", "metal"] as const;
export type StructureSoundFamily = (typeof STRUCTURE_SOUND_FAMILIES)[number];

/**
 * How a destroyed structure breaks apart: a rubble burst with dust (stone),
 * flying planks or stakes (palisades), splintering pieces (wooden turrets),
 * bent plates and shards (metal), or nothing extra ("none": the powder keg
 * keeps only its explosion).
 */
export const STRUCTURE_DESTROY_STYLES = [
  "rubble",
  "planks",
  "splinters",
  "plates",
  "none",
] as const;
export type StructureDestroyStyle = (typeof STRUCTURE_DESTROY_STYLES)[number];

/** Hit and destruction feedback of one material (`structures.json` -> `materialFeedback`). */
export type MaterialFeedbackProfile = {
  debris: StructureDebrisKind;
  sound: StructureSoundFamily;
  destroy: StructureDestroyStyle;
};

export type MaterialFeedbackConfig = Record<
  StructureWearAppearance,
  MaterialFeedbackProfile
>;

export type BreachConfig = {
  /** Fallback `breachDetourCells` for enemies without the field. */
  defaultDetourCells: number;
  /** Multiplies every enemy's detour threshold (one-number playtest knob). */
  detourScale: number;
  /** HP the per-enemy threshold is defined against (palisade L1). */
  referenceHp: number;
  /**
   * Sticky bash target: the structure an enemy is already committed to costs
   * this share of its price on later replans. One-sided: an enemy walking
   * around gets no matching bonus for staying on its detour.
   */
  hysteresis: number;
  /** Sunk-cost multiplier while the enemy is mid-swing on its target. */
  committedDiscount: number;
  maxDetourCells: number;
  /** Default multiplier on `combat.wall.damage` against structures. */
  structureDmgMul: number;
  /** Enemy hardly moving for this long next to a structure bashes it anyway (physics-stuck fallback). */
  stallBreachMs: number;
  /**
   * Fast-sapper turret vs wall goal: path-cost slack in nav cells. A turret must
   * beat the wall by this much to steal the goal; a committed turret keeps the
   * goal unless the wall path is better by this much.
   */
  sapperTurretPathMarginCells: number;
};

/**
 * HP-share thresholds (percent of max HP) for the wear stages shown on solid
 * structures: clean >= scuffedBelowPct > scuffed >= crackedBelowPct > cracked
 * >= crumblingBelowPct > crumbling.
 */
export type WearVisualsConfig = {
  scuffedBelowPct: number;
  crackedBelowPct: number;
  crumblingBelowPct: number;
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
  repairHpPct: number;
  repairChargePct: number;
  structureWinWearPct: number;
  /** HP-share thresholds (percent) of the wear stages drawn on structures. */
  wearVisuals: WearVisualsConfig;
  /** Night the Yard becomes buildable. */
  yardUnlockNight: number;
  /** Structure cap, one entry per Yard level (at least 3). */
  maxStructuresByYardLevel: number[];
  /** Highest tier each Yard level unlocks; one entry per cap entry. */
  tierByYardLevel: number[];
  maxSavedLayouts: number;
  layoutNameMaxLen: number;
  sandboxMaxStructures: number;
  /** Flight speed of arrow-turret and ballista bolts (WU/s); hero gear and talents never change it. */
  turretBoltSpeedWu: number;
  breach: BreachConfig;
  /** Hit debris, hit sounds and destruction style per `wearMaterial`. */
  materialFeedback: MaterialFeedbackConfig;
  types: Record<StructureTypeId, StructureDef>;
};

/** A structure placed in the saved base layout. */
export type PlacedStructure = {
  uid: string;
  typeId: StructureTypeId;
  /** Top-left tile of the footprint. */
  tileX: number;
  tileY: number;
  /** 1..the type's level count */
  level: number;
  hp: number;
  /** Trap/keg uses left; undefined for structures without charges. */
  charges?: number | undefined;
  /** Destroyed last night: shown as a ruin, rebuildable for `ruinRebuildPct` (kegs: `rebuyPct`) of the gold invested. */
  ruined?: boolean | undefined;
  /**
   * Spike traps only: uid of the solid structure this spike is mounted on.
   * When that structure is destroyed, sold or moved, the spike follows it
   * (destroyed with it, sold with it, moved with it).
   */
  anchorUid?: string | undefined;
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

/**
 * Stats row for a level, clamped to 1..levels.length (config validation
 * guarantees at least one row). The one level lookup every caller uses.
 */
export function levelStats(
  def: Pick<StructureDef, "levels">,
  level: number,
): StructureLevelStats {
  const i = Math.min(def.levels.length, Math.max(1, Math.floor(level) || 1));
  return def.levels[i - 1]!;
}

/** HP and charges of a brand-new (or fully repaired / rebuilt) structure at `level`. */
export function freshStats(
  def: Pick<StructureDef, "levels">,
  level: number,
): { hp: number; charges?: number } {
  const stats = levelStats(def, level);
  return stats.charges === undefined
    ? { hp: stats.hp }
    : { hp: stats.hp, charges: stats.charges };
}

/** First unused `<prefix><N>` id among `items` (structure uids `s<N>`, layout ids `l<N>`). */
export function nextPrefixedId(prefix: string, ids: Iterable<string>): string {
  const re = new RegExp(`^${prefix}(\\d+)$`);
  let max = 0;
  for (const id of ids) {
    const n = re.exec(id);
    if (n) max = Math.max(max, Number(n[1]));
  }
  return `${prefix}${max + 1}`;
}

/** Which layout an Endless / Wave Planner run starts with (debug modes). */
export type DefenseLayoutRef = { kind: "base" } | { kind: "saved"; id: string };
