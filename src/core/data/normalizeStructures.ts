import {
  STRUCTURE_TYPE_IDS,
  type BreachConfig,
  type StructureDef,
  type StructureLevelStats,
  type StructuresConfig,
  type StructureTypeId,
} from "../../structures/structureTypes";
import {
  ConfigLoadError,
  optionalFiniteNumber,
  requireArray,
  requireBoolean,
  requireFiniteNumber,
  requireRecord,
  requireString,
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
  "repairGoldPerHp",
  "repairGoldPerCharge",
  "structureWinWearPct",
  "yardUnlockNight",
  "maxStructuresByYardLevel",
  "tierByYardLevel",
  "maxSavedLayouts",
  "layoutNameMaxLen",
  "sandboxMaxStructures",
  "breach",
  "types",
] as const;

export const STRUCTURES_BREACH_BOOT_KEYS = [
  "defaultDetourCells",
  "detourScale",
  "referenceHp",
  "fixedCells",
  "cellsAcross",
  "hysteresis",
  "committedDiscount",
  "maxDetourCells",
  "structureDmgMul",
  "stallBreachMs",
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
  "rebuyPct",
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
] as const;

function positive(value: number, path: string): number {
  if (!(value > 0)) throw new ConfigLoadError(`Expected number > 0 at ${path}`);
  return value;
}
function nonNegative(value: number, path: string): number {
  if (value < 0) throw new ConfigLoadError(`Expected number >= 0 at ${path}`);
  return value;
}
function wholeNumber(value: number, path: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new ConfigLoadError(`Expected whole number >= 0 at ${path}`);
  }
  return value;
}

function numberTriple(raw: unknown, path: string): number[] {
  const arr = requireArray(raw, path);
  if (arr.length !== 3) {
    throw new ConfigLoadError(`Expected 3 entries at ${path}`);
  }
  return arr.map((v, i) =>
    wholeNumber(requireFiniteNumber(v, `${path}[${i}]`), `${path}[${i}]`),
  );
}

function normalizeBreach(raw: unknown, path: string): BreachConfig {
  const r = requireRecord(raw, path);
  const num = (k: (typeof STRUCTURES_BREACH_BOOT_KEYS)[number]) =>
    requireFiniteNumber(r[k], `${path}.${k}`);
  const out: BreachConfig = {
    defaultDetourCells: nonNegative(
      num("defaultDetourCells"),
      `${path}.defaultDetourCells`,
    ),
    detourScale: positive(num("detourScale"), `${path}.detourScale`),
    referenceHp: positive(num("referenceHp"), `${path}.referenceHp`),
    fixedCells: nonNegative(num("fixedCells"), `${path}.fixedCells`),
    cellsAcross: positive(num("cellsAcross"), `${path}.cellsAcross`),
    hysteresis: num("hysteresis"),
    committedDiscount: num("committedDiscount"),
    maxDetourCells: positive(num("maxDetourCells"), `${path}.maxDetourCells`),
    structureDmgMul: positive(
      num("structureDmgMul"),
      `${path}.structureDmgMul`,
    ),
    stallBreachMs: nonNegative(num("stallBreachMs"), `${path}.stallBreachMs`),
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

function normalizeLevel(
  raw: unknown,
  path: string,
  solid: boolean,
): StructureLevelStats {
  const r = requireRecord(raw, path);
  const hp = nonNegative(requireFiniteNumber(r.hp, `${path}.hp`), `${path}.hp`);
  if (solid && !(hp > 0)) {
    throw new ConfigLoadError(`Solid structure needs hp > 0 at ${path}.hp`);
  }
  const level: StructureLevelStats = {
    hp,
    cost: wholeNumber(
      requireFiniteNumber(r.cost, `${path}.cost`),
      `${path}.cost`,
    ),
  };
  for (const key of STRUCTURES_LEVEL_OPTIONAL_KEYS) {
    const v = optionalFiniteNumber(r[key], `${path}.${key}`);
    if (v !== undefined) level[key] = nonNegative(v, `${path}.${key}`);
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
  if (levels.length !== 3) {
    throw new ConfigLoadError(`Expected 3 levels at ${path}.levels`);
  }
  const def: StructureDef = {
    label: requireString(r.label, `${path}.label`),
    w: positive(requireFiniteNumber(r.w, `${path}.w`), `${path}.w`),
    h: positive(requireFiniteNumber(r.h, `${path}.h`), `${path}.h`),
    solid,
    yardLevel: positive(
      requireFiniteNumber(r.yardLevel, `${path}.yardLevel`),
      `${path}.yardLevel`,
    ),
    maxPerLayout: wholeNumber(
      requireFiniteNumber(r.maxPerLayout, `${path}.maxPerLayout`),
      `${path}.maxPerLayout`,
    ),
    levels,
  };
  if (!Number.isInteger(def.w) || !Number.isInteger(def.h)) {
    throw new ConfigLoadError(`Footprint must be whole tiles at ${path}`);
  }
  const mul = optionalFiniteNumber(
    r.heroDetonateMul,
    `${path}.heroDetonateMul`,
  );
  if (mul !== undefined)
    def.heroDetonateMul = positive(mul, `${path}.heroDetonateMul`);
  const rebuy = optionalFiniteNumber(r.rebuyPct, `${path}.rebuyPct`);
  if (rebuy !== undefined)
    def.rebuyPct = nonNegative(rebuy, `${path}.rebuyPct`);
  return def;
}

/** Validate `structures.json`; throws `ConfigLoadError` with the JSON path. */
export function normalizeStructures(raw: unknown): StructuresConfig {
  const r = requireRecord(raw, "structures");
  const n = (key: string) => requireFiniteNumber(r[key], `structures.${key}`);
  const cfg = {
    buildRowMin: wholeNumber(n("buildRowMin"), "structures.buildRowMin"),
    buildRowMax: wholeNumber(n("buildRowMax"), "structures.buildRowMax"),
    buildRowMinYard3: wholeNumber(
      n("buildRowMinYard3"),
      "structures.buildRowMinYard3",
    ),
    buildRowMaxYard3: wholeNumber(
      n("buildRowMaxYard3"),
      "structures.buildRowMaxYard3",
    ),
    heroClearingColMin: wholeNumber(
      n("heroClearingColMin"),
      "structures.heroClearingColMin",
    ),
    heroClearingColMax: wholeNumber(
      n("heroClearingColMax"),
      "structures.heroClearingColMax",
    ),
    heroClearingRowMin: wholeNumber(
      n("heroClearingRowMin"),
      "structures.heroClearingRowMin",
    ),
    heroClearingRowMax: wholeNumber(
      n("heroClearingRowMax"),
      "structures.heroClearingRowMax",
    ),
    refundPct: nonNegative(n("refundPct"), "structures.refundPct"),
    ruinRebuildPct: nonNegative(
      n("ruinRebuildPct"),
      "structures.ruinRebuildPct",
    ),
    repairGoldPerHp: nonNegative(
      n("repairGoldPerHp"),
      "structures.repairGoldPerHp",
    ),
    repairGoldPerCharge: nonNegative(
      n("repairGoldPerCharge"),
      "structures.repairGoldPerCharge",
    ),
    structureWinWearPct: nonNegative(
      n("structureWinWearPct"),
      "structures.structureWinWearPct",
    ),
    yardUnlockNight: wholeNumber(
      n("yardUnlockNight"),
      "structures.yardUnlockNight",
    ),
    maxStructuresByYardLevel: numberTriple(
      r.maxStructuresByYardLevel,
      "structures.maxStructuresByYardLevel",
    ),
    tierByYardLevel: numberTriple(
      r.tierByYardLevel,
      "structures.tierByYardLevel",
    ),
    maxSavedLayouts: wholeNumber(
      n("maxSavedLayouts"),
      "structures.maxSavedLayouts",
    ),
    layoutNameMaxLen: positive(
      n("layoutNameMaxLen"),
      "structures.layoutNameMaxLen",
    ),
    sandboxMaxStructures: positive(
      n("sandboxMaxStructures"),
      "structures.sandboxMaxStructures",
    ),
    breach: normalizeBreach(r.breach, "structures.breach"),
  };
  if (
    cfg.buildRowMin > cfg.buildRowMax ||
    cfg.buildRowMinYard3 > cfg.buildRowMaxYard3
  ) {
    throw new ConfigLoadError("structures build row range is inverted");
  }
  for (const [i, t] of cfg.tierByYardLevel.entries()) {
    if (t < 1 || t > 3) {
      throw new ConfigLoadError(
        `Expected tier 1..3 at structures.tierByYardLevel[${i}]`,
      );
    }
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
  return { ...cfg, types };
}
