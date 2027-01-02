import {
  STRUCTURE_TYPE_IDS,
  STRUCTURE_DEBRIS_KINDS,
  STRUCTURE_DESTROY_STYLES,
  STRUCTURE_SOUND_FAMILIES,
  STRUCTURE_WEAR_APPEARANCES,
  type MaterialFeedbackConfig,
  type BreachConfig,
  type StructureDef,
  type StructureLevelStats,
  type StructuresConfig,
  type WearVisualsConfig,
  type StructureTypeId,
} from "../../structures/structureTypes";
import {
  ConfigLoadError,
  requireArray,
  requireBoolean,
  requireFiniteNumber,
  requireNonNegative,
  requireOneOf,
  requirePositive,
  requireRecord,
  requireString,
  requireWholeNumber,
} from "./configValidation";

/** Boot-required scalar keys at the root of `structures.json` (see `DATA_FIELDS.md`). */
export const STRUCTURES_ROOT_BOOT_KEYS = [
  "buildRowMin",
  "buildRowMax",
  "buildRowMinYard3",
  "buildRowMaxYard3",
  "heroClearingColMin",
  "heroClearingColMax",
  "heroClearingRowMin",
  "heroClearingRowMax",
  "refundPct",
  "ruinRebuildPct",
  "repairHpPct",
  "repairChargePct",
  "structureWinWearPct",
  "wearVisuals",
  "yardUnlockNight",
  "maxStructuresByYardLevel",
  "tierByYardLevel",
  "maxSavedLayouts",
  "layoutNameMaxLen",
  "sandboxMaxStructures",
  "turretBoltSpeedWu",
  "breach",
  "types",
] as const;

/** Optional root keys of `structures.json`. */
export const STRUCTURES_ROOT_OPTIONAL_KEYS = ["materialFeedback"] as const;

export const STRUCTURES_MATERIAL_FEEDBACK_KEYS = [
  "debris",
  "sound",
  "destroy",
] as const;

export const STRUCTURES_WEAR_VISUALS_BOOT_KEYS = [
  "scuffedBelowPct",
  "crackedBelowPct",
  "crumblingBelowPct",
] as const;

export const STRUCTURES_BREACH_BOOT_KEYS = [
  "defaultDetourCells",
  "detourScale",
  "hysteresis",
  "committedDiscount",
  "maxDetourCells",
  "structureDmgMul",
  "stallBreachMs",
  "sapperTurretPathMarginCells",
] as const;

export const STRUCTURES_TYPE_BOOT_KEYS = [
  "label",
  "w",
  "h",
  "solid",
  "yardLevel",
  "maxPerLayout",
  "levels",
] as const;
export const STRUCTURES_TYPE_OPTIONAL_KEYS = [
  "heroDetonateMul",
  "wearMaterial",
  "destroyStyle",
  "rebuyPct",
  "wonNightChargeWearPct",
] as const;

export const STRUCTURES_LEVEL_BOOT_KEYS = ["hp", "cost"] as const;
export const STRUCTURES_LEVEL_OPTIONAL_KEYS = [
  "damage",
  "cooldownMs",
  "charges",
  "rangeWu",
  "minRangeWu",
  "pierce",
  "slowPct",
  "slowMs",
  "radiusWu",
  "triggerWu",
  "yardLevel",
] as const;

/**
 * One entry per Yard level. The first three are the shipped levels; more
 * entries extend the Yard (a level-5 Yard needs five cap/tier rows).
 */
function yardLevels(raw: unknown, path: string): number[] {
  const arr = requireArray(raw, path);
  if (arr.length < 3) {
    throw new ConfigLoadError(`Expected at least 3 entries at ${path}`);
  }
  return arr.map((v, i) => requireWholeNumber(v, `${path}[${i}]`));
}

/**
 * `referenceHp` is not in the file: it is the palisade's level-1 HP (the wall
 * every per-enemy `breachDetourCells` threshold is defined against), so the
 * two can never drift apart.
 */
function normalizeBreach(
  raw: unknown,
  path: string,
  referenceHp: number,
): BreachConfig {
  const r = requireRecord(raw, path);
  type Key = (typeof STRUCTURES_BREACH_BOOT_KEYS)[number];
  const nn = (k: Key) => requireNonNegative(r[k], `${path}.${k}`);
  const pos = (k: Key) => requirePositive(r[k], `${path}.${k}`);
  const num = (k: Key) => requireFiniteNumber(r[k], `${path}.${k}`);
  const out: BreachConfig = {
    defaultDetourCells: nn("defaultDetourCells"),
    detourScale: pos("detourScale"),
    referenceHp,
    hysteresis: num("hysteresis"),
    committedDiscount: num("committedDiscount"),
    maxDetourCells: pos("maxDetourCells"),
    structureDmgMul: pos("structureDmgMul"),
    stallBreachMs: nn("stallBreachMs"),
    sapperTurretPathMarginCells: nn("sapperTurretPathMarginCells"),
  };
  if (!(out.hysteresis > 0 && out.hysteresis <= 1)) {
    throw new ConfigLoadError(
      `Expected number in (0, 1] at ${path}.hysteresis`,
    );
  }
  if (!(out.committedDiscount > 0 && out.committedDiscount <= 1)) {
    throw new ConfigLoadError(
      `Expected number in (0, 1] at ${path}.committedDiscount`,
    );
  }
  if (out.defaultDetourCells > out.maxDetourCells) {
    throw new ConfigLoadError(
      `${path}.defaultDetourCells must be <= ${path}.maxDetourCells`,
    );
  }
  return out;
}

/** Wear-stage thresholds: percents strictly decreasing inside (0, 100). */
function normalizeWearVisuals(raw: unknown, path: string): WearVisualsConfig {
  const r = requireRecord(raw, path);
  const pct = (k: (typeof STRUCTURES_WEAR_VISUALS_BOOT_KEYS)[number]) => {
    const v = requirePositive(r[k], `${path}.${k}`);
    if (v >= 100) {
      throw new ConfigLoadError(`Expected a percent below 100 at ${path}.${k}`);
    }
    return v;
  };
  const out: WearVisualsConfig = {
    scuffedBelowPct: pct("scuffedBelowPct"),
    crackedBelowPct: pct("crackedBelowPct"),
    crumblingBelowPct: pct("crumblingBelowPct"),
  };
  if (
    !(out.scuffedBelowPct > out.crackedBelowPct) ||
    !(out.crackedBelowPct > out.crumblingBelowPct)
  ) {
    throw new ConfigLoadError(
      `${path} thresholds must decrease: scuffedBelowPct > crackedBelowPct > crumblingBelowPct`,
    );
  }
  return out;
}

function normalizeLevel(
  raw: unknown,
  path: string,
  solid: boolean,
): StructureLevelStats {
  const r = requireRecord(raw, path);
  const hp = requireNonNegative(r.hp, `${path}.hp`);
  if (solid && !(hp > 0)) {
    throw new ConfigLoadError(`Solid structure needs hp > 0 at ${path}.hp`);
  }
  const level: StructureLevelStats = {
    hp,
    cost: requireWholeNumber(r.cost, `${path}.cost`),
  };
  for (const key of STRUCTURES_LEVEL_OPTIONAL_KEYS) {
    if (r[key] === undefined) continue;
    if (key === "yardLevel") {
      level.yardLevel = requirePositive(r.yardLevel, `${path}.yardLevel`);
      continue;
    }
    level[key] = requireNonNegative(r[key], `${path}.${key}`);
  }
  if (level.slowPct !== undefined && level.slowPct > 100) {
    throw new ConfigLoadError(`Expected a percent 0..100 at ${path}.slowPct`);
  }
  return level;
}

function normalizeType(id: string, raw: unknown): StructureDef {
  const path = `structures.types.${id}`;
  const r = requireRecord(raw, path);
  const solid = requireBoolean(r.solid, `${path}.solid`);
  const levels = requireArray(r.levels, `${path}.levels`).map((l, i) =>
    normalizeLevel(l, `${path}.levels[${i}]`, solid),
  );
  if (levels.length < 1) {
    throw new ConfigLoadError(`Expected at least 1 level at ${path}.levels`);
  }
  const def: StructureDef = {
    label: requireString(r.label, `${path}.label`),
    w: requirePositive(r.w, `${path}.w`),
    h: requirePositive(r.h, `${path}.h`),
    solid,
    yardLevel: requirePositive(r.yardLevel, `${path}.yardLevel`),
    maxPerLayout: requireWholeNumber(r.maxPerLayout, `${path}.maxPerLayout`),
    levels,
  };
  if (!Number.isInteger(def.w) || !Number.isInteger(def.h)) {
    throw new ConfigLoadError(`Footprint must be whole tiles at ${path}`);
  }
  if (r.heroDetonateMul !== undefined) {
    def.heroDetonateMul = requirePositive(
      r.heroDetonateMul,
      `${path}.heroDetonateMul`,
    );
  }
  if (r.destroyStyle !== undefined) {
    def.destroyStyle = requireOneOf(
      r.destroyStyle,
      STRUCTURE_DESTROY_STYLES,
      `${path}.destroyStyle`,
    );
  }
  if (r.rebuyPct !== undefined) {
    def.rebuyPct = requireNonNegative(r.rebuyPct, `${path}.rebuyPct`);
  }
  if (r.wearMaterial !== undefined) {
    def.wearMaterial = requireOneOf(
      r.wearMaterial,
      STRUCTURE_WEAR_APPEARANCES,
      `${path}.wearMaterial`,
    );
  }
  if (r.wonNightChargeWearPct !== undefined) {
    const pct = requireNonNegative(
      r.wonNightChargeWearPct,
      `${path}.wonNightChargeWearPct`,
    );
    if (pct > 100) {
      throw new ConfigLoadError(
        `Expected a percent 0..100 at ${path}.wonNightChargeWearPct`,
      );
    }
    def.wonNightChargeWearPct = pct;
  }
  return def;
}

/**
 * Shipped feedback per material, used when `materialFeedback` (or one of its
 * materials) is absent. The keg ("tint") is a wooden barrel: wood splinters
 * and a wood knock, and no destruction burst because it explodes.
 */
export const DEFAULT_MATERIAL_FEEDBACK: MaterialFeedbackConfig = {
  stone: { debris: "chips", sound: "stone", destroy: "rubble" },
  wood: { debris: "splinters", sound: "wood", destroy: "splinters" },
  metal: { debris: "sparks", sound: "metal", destroy: "plates" },
  tint: { debris: "splinters", sound: "wood", destroy: "none" },
};

function normalizeMaterialFeedback(
  raw: unknown,
  path: string,
): MaterialFeedbackConfig {
  const out = {} as MaterialFeedbackConfig;
  const r = raw === undefined ? {} : requireRecord(raw, path);
  for (const key of Object.keys(r)) {
    if (!(STRUCTURE_WEAR_APPEARANCES as readonly string[]).includes(key)) {
      throw new ConfigLoadError(`Unknown material "${key}" at ${path}`);
    }
  }
  for (const material of STRUCTURE_WEAR_APPEARANCES) {
    const fallback = DEFAULT_MATERIAL_FEEDBACK[material];
    if (r[material] === undefined) {
      out[material] = { ...fallback };
      continue;
    }
    const at = `${path}.${material}`;
    const row = requireRecord(r[material], at);
    for (const key of Object.keys(row)) {
      if (
        !(STRUCTURES_MATERIAL_FEEDBACK_KEYS as readonly string[]).includes(key)
      ) {
        throw new ConfigLoadError(`Unknown key "${key}" at ${at}`);
      }
    }
    out[material] = {
      debris:
        row.debris === undefined
          ? fallback.debris
          : requireOneOf(row.debris, STRUCTURE_DEBRIS_KINDS, `${at}.debris`),
      sound:
        row.sound === undefined
          ? fallback.sound
          : requireOneOf(row.sound, STRUCTURE_SOUND_FAMILIES, `${at}.sound`),
      destroy:
        row.destroy === undefined
          ? fallback.destroy
          : requireOneOf(
              row.destroy,
              STRUCTURE_DESTROY_STYLES,
              `${at}.destroy`,
            ),
    };
  }
  return out;
}

/** Validate `structures.json`; throws `ConfigLoadError` with the JSON path. */
export function normalizeStructures(raw: unknown): StructuresConfig {
  const r = requireRecord(raw, "structures");
  const whole = (key: string) =>
    requireWholeNumber(r[key], `structures.${key}`);
  const nn = (key: string) => requireNonNegative(r[key], `structures.${key}`);
  const pos = (key: string) => requirePositive(r[key], `structures.${key}`);
  const cfg = {
    buildRowMin: whole("buildRowMin"),
    buildRowMax: whole("buildRowMax"),
    buildRowMinYard3: whole("buildRowMinYard3"),
    buildRowMaxYard3: whole("buildRowMaxYard3"),
    heroClearingColMin: whole("heroClearingColMin"),
    heroClearingColMax: whole("heroClearingColMax"),
    heroClearingRowMin: whole("heroClearingRowMin"),
    heroClearingRowMax: whole("heroClearingRowMax"),
    refundPct: nn("refundPct"),
    ruinRebuildPct: nn("ruinRebuildPct"),
    repairHpPct: nn("repairHpPct"),
    repairChargePct: nn("repairChargePct"),
    structureWinWearPct: nn("structureWinWearPct"),
    wearVisuals: normalizeWearVisuals(r.wearVisuals, "structures.wearVisuals"),
    yardUnlockNight: whole("yardUnlockNight"),
    maxStructuresByYardLevel: yardLevels(
      r.maxStructuresByYardLevel,
      "structures.maxStructuresByYardLevel",
    ),
    tierByYardLevel: yardLevels(
      r.tierByYardLevel,
      "structures.tierByYardLevel",
    ),
    maxSavedLayouts: whole("maxSavedLayouts"),
    layoutNameMaxLen: pos("layoutNameMaxLen"),
    sandboxMaxStructures: pos("sandboxMaxStructures"),
    turretBoltSpeedWu: pos("turretBoltSpeedWu"),
  };
  if (
    cfg.buildRowMin > cfg.buildRowMax ||
    cfg.buildRowMinYard3 > cfg.buildRowMaxYard3
  ) {
    throw new ConfigLoadError("structures build row range is inverted");
  }
  const typesRaw = requireRecord(r.types, "structures.types");
  const types = {} as Record<StructureTypeId, StructureDef>;
  for (const id of STRUCTURE_TYPE_IDS) {
    types[id] = normalizeType(id, typesRaw[id]);
  }
  for (const key of Object.keys(typesRaw)) {
    if (!(STRUCTURE_TYPE_IDS as readonly string[]).includes(key)) {
      throw new ConfigLoadError(
        `Unknown structure type "${key}" at structures.types`,
      );
    }
  }
  // `tierByYardLevel` names the top structure tier each Yard level unlocks, so it
  // needs one row per cap row and must never point past the longest ladder.
  const topTier = Math.max(
    3,
    ...Object.values(types).map((t) => t.levels.length),
  );
  if (cfg.maxStructuresByYardLevel.length !== cfg.tierByYardLevel.length) {
    throw new ConfigLoadError(
      "structures.tierByYardLevel must have one entry per maxStructuresByYardLevel entry",
    );
  }
  for (const [i, t] of cfg.tierByYardLevel.entries()) {
    if (t < 1 || t > topTier) {
      throw new ConfigLoadError(
        `Expected tier 1..${topTier} at structures.tierByYardLevel[${i}]`,
      );
    }
  }
  const breach = normalizeBreach(
    r.breach,
    "structures.breach",
    types.palisade.levels[0]!.hp,
  );
  const materialFeedback = normalizeMaterialFeedback(
    r.materialFeedback,
    "structures.materialFeedback",
  );
  return { ...cfg, breach, materialFeedback, types };
}
